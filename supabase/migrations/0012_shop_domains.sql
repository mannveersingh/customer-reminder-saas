-- 0012_shop_domains: a Pro shop on its own domain (www.rameshkirana.com), and shop pages of Pro
-- shops without our name on them.
-- Run after 0011 in the Supabase SQL editor. The app works before and after it: until it has run,
-- "Apna domain" says that it isn't available yet. Running it twice is safe.
--
-- How a domain is proven: every shop gets its own secret target, <target>.shops.<our domain>.
-- Only someone who controls the domain can point it there (CNAME). The Worker looks that up in
-- DNS and only then moves the domain past "pending". A domain that someone has only typed in is
-- never shown, never listed, and blocks nobody else.

begin;

-- The domain while it works. Set only by the functions below: owners have no right to update it.
alter table public.businesses add column if not exists own_domain text;

create table if not exists public.shop_domains (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  hostname    text not null check (char_length(hostname) <= 120 and hostname = lower(hostname)),
  target      text not null unique check (target ~ '^[a-z0-9]{20}$'),
  -- pending: only typed in. issuing: DNS is right, Cloudflare makes the certificate. live: works.
  status      text not null default 'pending' check (status in ('pending', 'issuing', 'live')),
  cloudflare_id text check (cloudflare_id ~ '^[A-Za-z0-9-]{8,64}$'),
  created_at  timestamptz not null default now(),
  live_at     timestamptz,
  check (status = 'pending' or cloudflare_id is not null)
);
-- One domain, one shop. Only proven ones count.
create unique index if not exists shop_domains_proven on public.shop_domains (hostname) where status <> 'pending';

-- Only the Worker's functions below use the table.
alter table public.shop_domains enable row level security;
revoke all on public.shop_domains from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------

create or replace function private.is_pro(p_plan text, p_expires_at timestamptz)
returns boolean
language sql stable set search_path = ''
as $$ select p_plan = 'pro' and (p_expires_at is null or p_expires_at > now()) $$;

-- The shop's domain, if visitors can use it now. When the plan ends, the page is back on our link.
create or replace function private.shop_domain(b public.businesses)
returns text
language sql stable set search_path = ''
as $$ select case when private.is_pro(b.plan, b.plan_expires_at) then b.own_domain end $$;

-- null = fine. The Worker checks the form too; this is the rule. Our own names, addresses of
-- website builders, and names used in scams (the same list as for shop links, slug_problem()).
create or replace function public.domain_problem(p_host text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when coalesce(p_host, '') !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.){2,4}[a-z]{2,24}$' or char_length(p_host) > 120 then 'format'
    -- xn-- names can look the same as another name.
    when p_host ~ '(^|\.)xn--' then 'format'
    when p_host ~ '(^|\.)(linkifykart|linkifycart)\.'
      or p_host ~ '(^|\.)(pages\.dev|workers\.dev|github\.io|vercel\.app|netlify\.app|web\.app|firebaseapp\.com|blogspot\.com|wordpress\.com|myshopify\.com|wixsite\.com|weebly\.com|herokuapp\.com|gov\.in|nic\.in|ac\.in|edu\.in|res\.in|mil\.in|bank\.in)$'
      then 'reserved'
    when exists (select 1 from unnest(string_to_array(p_host, '.')) label
                  where public.slug_problem(rtrim(left(label, 30), '-')) = 'blocked') then 'blocked'
  end
$$;

-- ---------------------------------------------------------------------------
-- 2. The owner's wizard. The Worker passes the logged-in user as p_owner.
-- ---------------------------------------------------------------------------

create or replace function public.domain_status(p_owner uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'pro', private.is_pro(b.plan, b.plan_expires_at),
           'hostname', d.hostname, 'target', d.target, 'status', d.status, 'cloudflare_id', d.cloudflare_id)
    from public.businesses b
    left join public.shop_domains d on d.business_id = b.id
   where b.owner_id = p_owner
$$;

create or replace function private.own_pro_shop(p_owner uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_biz public.businesses%rowtype;
begin
  select * into v_biz from public.businesses where owner_id = p_owner;
  if not found then raise exception 'no_business'; end if;
  if not private.is_pro(v_biz.plan, v_biz.plan_expires_at) then raise exception 'pro_needed'; end if;
  return v_biz.id;
end;
$$;

create or replace function private.domain_taken(p_host text, p_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.shop_domains
                  where hostname = p_host and status <> 'pending' and business_id <> p_business_id)
$$;

-- The owner has typed a domain. Typing another one keeps the target, so a DNS record that was
-- already made stays right.
create or replace function public.domain_choose(p_owner uuid, p_host text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_business uuid := private.own_pro_shop(p_owner);
  v_problem  text := public.domain_problem(p_host);
begin
  if v_problem is not null then raise exception 'domain_%', v_problem; end if;
  if private.domain_taken(p_host, v_business) then raise exception 'domain_taken'; end if;
  insert into public.shop_domains as d (business_id, hostname, target)
  values (v_business, p_host, substr(md5(gen_random_uuid()::text), 1, 20))
  on conflict (business_id) do update set hostname = excluded.hostname where d.status = 'pending';
  if not exists (select 1 from public.shop_domains where business_id = v_business and hostname = p_host) then
    raise exception 'disconnect_first';
  end if;
  return public.domain_status(p_owner);
end;
$$;

-- May this shop's domain be set up at Cloudflare now? The Worker asks before it creates anything
-- there. 95: Cloudflare's free plan includes 100 domains and charges for more.
create or replace function public.domain_may_start(p_owner uuid, p_host text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_business uuid := private.own_pro_shop(p_owner);
begin
  if not exists (select 1 from public.shop_domains where business_id = v_business and hostname = p_host) then
    raise exception 'no_domain';
  end if;
  if private.domain_taken(p_host, v_business) then raise exception 'domain_taken'; end if;
  if (select count(*) from public.shop_domains where status <> 'pending' and business_id <> v_business) >= 95 then
    raise exception 'domains_full';
  end if;
  return true;
end;
$$;

-- What the Worker found out from DNS and Cloudflare.
create or replace function public.domain_progress(p_owner uuid, p_host text, p_status text, p_cloudflare_id text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_business uuid := private.own_pro_shop(p_owner);
  v_old      text;
begin
  if p_status not in ('issuing', 'live') then raise exception 'bad_status'; end if;
  select status into v_old from public.shop_domains where business_id = v_business and hostname = p_host for update;
  if not found then raise exception 'no_domain'; end if;
  begin
    update public.shop_domains
       set status = p_status, cloudflare_id = p_cloudflare_id,
           live_at = case when p_status = 'live' then coalesce(live_at, now()) else live_at end
     where business_id = v_business;
  exception when unique_violation then
    raise exception 'domain_taken';
  end;
  update public.businesses set own_domain = case when p_status = 'live' then p_host end where id = v_business;
  if p_status = 'live' and v_old <> 'live' then
    insert into public.audit_log (actor_id, business_id, action, entity, entity_id, details)
    values (p_owner, v_business, 'domain_live', 'businesses', v_business, jsonb_build_object('name', p_host));
  end if;
  return public.domain_status(p_owner);
end;
$$;

-- Works on every plan: an owner whose Pro plan has ended must be able to take the domain away.
create or replace function public.domain_disconnect(p_owner uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_business uuid;
  v_host     text;
begin
  delete from public.shop_domains d using public.businesses b
   where b.id = d.business_id and b.owner_id = p_owner
  returning d.business_id, d.hostname into v_business, v_host;
  if found then
    update public.businesses set own_domain = null where id = v_business;
    insert into public.audit_log (actor_id, business_id, action, entity, entity_id, details)
    values (p_owner, v_business, 'domain_removed', 'businesses', v_business, jsonb_build_object('name', v_host));
  end if;
  return public.domain_status(p_owner);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. For visitors
-- ---------------------------------------------------------------------------

-- Which shop a domain opens. One exact domain at a time, like public_shop(): nobody can list
-- them. pro = false: the plan has ended, and the visitor is sent to the shop's link with us.
create or replace function public.domain_shop(p_host text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('slug', b.slug, 'pro', private.is_pro(b.plan, b.plan_expires_at))
    from public.shop_domains d join public.businesses b on b.id = d.business_id
   where d.hostname = p_host and d.status <> 'pending'
$$;

-- As in 0011, plus white_label (a Pro shop: our name is not on its page) and domain.
create or replace function public.public_shop(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'slug', b.slug, 'type', b.type,
    'whatsapp_number', b.whatsapp_number, 'upi_id', b.upi_id, 'is_open', b.is_open,
    'city', b.city, 'category', b.category, 'address', b.address,
    'logo_path', b.logo_path, 'cover_path', b.cover_path,
    'opens_at', to_char(b.opens_at, 'HH24:MI'), 'closes_at', to_char(b.closes_at, 'HH24:MI'),
    'weekly_off', b.weekly_off, 'list_in_search', b.list_in_search,
    'tagline', b.tagline, 'about', b.about, 'owner_name', b.owner_name, 'owner_photo_path', b.owner_photo_path,
    'white_label', private.is_pro(b.plan, b.plan_expires_at), 'domain', private.shop_domain(b),
    'theme', b.theme, 'instagram_url', b.instagram_url, 'facebook_url', b.facebook_url, 'youtube_url', b.youtube_url,
    'x_url', b.x_url, 'maps_url', b.maps_url, 'pincode', b.pincode, 'lat', b.lat, 'lng', b.lng,
    'online_payment', (select case when g.is_test then 'test' else 'live' end
                         from public.payment_gateways g where g.business_id = b.id and g.is_active),
    'products', case when b.is_open and b.type <> 'service' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'price_paise', p.price_paise, 'mrp_paise', p.mrp_paise,
               'unit', p.unit, 'image_path', p.image_path, 'category', p.category,
               'food_type', p.food_type, 'few_left', p.few_left)
             order by p.sort_order, p.name)
        from (select * from public.products
               where business_id = b.id and is_available
               order by sort_order, name
               limit 500) p), '[]'::jsonb)
    else '[]'::jsonb end)
  from public.businesses b
  where b.slug = public.current_slug(p_slug)
$$;


-- As in 0010, plus white_label and domain.
create or replace function public.order_for_email(p_order_id uuid, p_owner uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select public.public_order_json(o, b) || jsonb_build_object(
           'status',         o.status,
           'payment_status', o.payment_status,
           'payment_claim',  o.payment_claim,
           'utr_last4',      right(o.payment_utr, 4),
           'customer_email', o.customer_email,
           'owner_email',    u.email,
           'slug',           b.slug,
           'white_label',    private.is_pro(b.plan, b.plan_expires_at),
           'domain',         private.shop_domain(b),
           'paid_online',    o.gateway_payment_id is not null,
           'online_payment', (select case when g.is_test then 'test' else 'live' end
                                from public.payment_gateways g where g.business_id = b.id and g.is_active))
    from public.orders o
    join public.businesses b on b.id = o.business_id
    left join auth.users u on u.id = b.owner_id
   where o.id = p_order_id
     and (p_owner is null or private.member_role(b.id, p_owner) is not null)
$$;


-- As in 0009, but a shop with its own domain is in the sitemap there, not in ours.
create or replace function public.sitemap_shops()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(s.slug order by s.slug), '[]'::jsonb)
    from (select b.slug from public.businesses b
           where b.list_in_search and b.is_open
             and private.shop_domain(b) is null
             and (b.type = 'service'
                  or exists (select 1 from public.products p where p.business_id = b.id and p.is_available))
           order by b.created_at
           limit 40000) s
$$;


-- ---------------------------------------------------------------------------
-- 4. Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  private.is_pro(text, timestamptz), private.shop_domain(public.businesses), private.own_pro_shop(uuid), private.domain_taken(text, uuid),
  public.domain_problem(text), public.domain_status(uuid), public.domain_choose(uuid, text), public.domain_may_start(uuid, text),
  public.domain_progress(uuid, text, text, text), public.domain_disconnect(uuid), public.domain_shop(text)
from public, anon, authenticated, service_role;
grant execute on function
  public.domain_status(uuid), public.domain_choose(uuid, text), public.domain_may_start(uuid, text),
  public.domain_progress(uuid, text, text, text), public.domain_disconnect(uuid)
to service_role;
grant execute on function public.domain_shop(text) to anon, authenticated, service_role;

commit;
