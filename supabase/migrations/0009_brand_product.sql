-- 0009_brand_product: shop profile, message templates, dashboard numbers, shops for the
-- sitemap, and online payments through the shop's own Razorpay account.
-- Run after 0008 in the Supabase SQL editor, BEFORE deploying the app version that needs it.
-- The app version before it keeps working after this file has run. Running it twice is safe.

begin;

-- ---------------------------------------------------------------------------
-- 1. Shop profile and message templates (owners edit them in Settings)
-- ---------------------------------------------------------------------------

alter table public.businesses
  add column if not exists logo_path         text,
  add column if not exists cover_path        text,
  add column if not exists category          text,
  add column if not exists address           text, -- shown on the shop page
  add column if not exists opens_at          time,
  add column if not exists closes_at         time,
  add column if not exists weekly_off        smallint, -- 0 = Sunday ... 6 = Saturday
  add column if not exists list_in_search    boolean not null default true,
  add column if not exists message_templates jsonb not null default '{}';

alter table public.businesses
  drop constraint if exists businesses_logo_path_check,
  drop constraint if exists businesses_cover_path_check,
  drop constraint if exists businesses_category_check,
  drop constraint if exists businesses_address_check,
  drop constraint if exists businesses_hours_check,
  drop constraint if exists businesses_weekly_off_check,
  drop constraint if exists businesses_message_templates_check;
alter table public.businesses
  -- Photos are in the product-images bucket, in the business's own folder (like products).
  add constraint businesses_logo_path_check check (
    logo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$' and split_part(logo_path, '/', 1) = id::text),
  add constraint businesses_cover_path_check check (
    cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$' and split_part(cover_path, '/', 1) = id::text),
  add constraint businesses_category_check check (char_length(category) between 1 and 60),
  add constraint businesses_address_check check (char_length(address) between 1 and 200),
  add constraint businesses_hours_check check ((opens_at is null) = (closes_at is null)),
  add constraint businesses_weekly_off_check check (weekly_off between 0 and 6),
  add constraint businesses_message_templates_check check (
    jsonb_typeof(message_templates) = 'object' and octet_length(message_templates::text) <= 12000);

grant update (logo_path, cover_path, category, address, opens_at, closes_at, weekly_off, list_in_search, message_templates)
  on public.businesses to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Online payments with the shop's own Razorpay account
--
--    The customer pays Razorpay, and Razorpay pays the shop's bank account. LinkifyKart
--    never holds the money. The Worker keeps the shop's keys encrypted (AES-GCM, with a key
--    that only the Worker has) and calls the functions below as service_role. Owners and
--    customers have no access to these tables at all.
-- ---------------------------------------------------------------------------

create table if not exists public.payment_gateways (
  id                 uuid primary key default gen_random_uuid(), -- in the webhook address
  business_id        uuid not null unique references public.businesses (id) on delete cascade,
  key_id             text not null check (key_id ~ '^rzp_(test|live)_[A-Za-z0-9]{8,40}$'),
  key_secret_enc     text not null check (key_secret_enc ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  webhook_secret_enc text not null check (webhook_secret_enc ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  is_test            boolean generated always as (key_id like 'rzp_test_%') stored,
  -- Set when the owner has finished every step. Customers see the pay button only then.
  is_active          boolean not null default false,
  webhook_seen_at    timestamptz, -- the last correctly signed message from Razorpay
  created_at         timestamptz not null default now()
);

create table if not exists public.gateway_payments (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  order_id         uuid not null references public.orders (id) on delete cascade,
  key_id           text not null,
  gateway_order_id text not null unique check (gateway_order_id ~ '^order_[A-Za-z0-9]{6,40}$'),
  amount_paise     integer not null check (amount_paise >= 100),
  is_test          boolean not null,
  payment_id       text unique check (payment_id ~ '^pay_[A-Za-z0-9]{6,40}$'),
  paid_at          timestamptz,
  created_at       timestamptz not null default now(),
  check ((payment_id is null) = (paid_at is null))
);
create index if not exists gateway_payments_order on public.gateway_payments (order_id, created_at);
create index if not exists gateway_payments_business on public.gateway_payments (business_id);

-- Razorpay may send the same message more than once: each event id is used once.
create table if not exists public.gateway_events (
  business_id uuid not null references public.businesses (id) on delete cascade,
  event_id    text not null check (char_length(event_id) between 1 and 100),
  created_at  timestamptz not null default now(),
  primary key (business_id, event_id)
);

alter table public.payment_gateways enable row level security;
alter table public.gateway_payments enable row level security;
alter table public.gateway_events   enable row level security;
-- No policies on purpose: only the Worker reads and writes these.
revoke all on public.payment_gateways, public.gateway_payments, public.gateway_events
  from anon, authenticated, service_role;
grant select, insert, update, delete on public.payment_gateways to service_role;
grant select, insert, update on public.gateway_payments to service_role;
grant select, insert on public.gateway_events to service_role;

-- A verified payment has either a UTR that the shop checked, or a Razorpay payment id.
alter table public.orders add column if not exists gateway_payment_id text;
alter table public.orders
  drop constraint if exists orders_payment_claim_check,
  drop constraint if exists orders_gateway_payment_id_check;
alter table public.orders
  add constraint orders_gateway_payment_id_check check (gateway_payment_id ~ '^pay_[A-Za-z0-9]{6,40}$'),
  add constraint orders_payment_claim_check
    check (payment_claim in ('unpaid', 'payment_claimed', 'verified', 'rejected')
           and (payment_claim = 'unpaid' or payment_utr is not null
                or (payment_claim = 'verified' and gateway_payment_id is not null)));

-- What the owner may know about the connection. Never a secret, not even encrypted.
create or replace function public.gateway_status(p_owner uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
           'business_id',     b.id,
           'connected',       g.id is not null,
           'gateway_id',      g.id,
           'key_hint',        left(g.key_id, 9) || '…' || right(g.key_id, 4),
           'test',            coalesce(g.is_test, false),
           'active',          coalesce(g.is_active, false),
           'webhook_seen_at', g.webhook_seen_at)
    from public.businesses b
    left join public.payment_gateways g on g.business_id = b.id
   where b.owner_id = p_owner
$$;

-- Saves keys that the Worker has just tried with Razorpay. New keys need a new webhook
-- secret, so the owner goes through the last step again.
create or replace function public.gateway_connect(p_owner uuid, p_key_id text, p_key_secret_enc text, p_webhook_secret_enc text)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_business uuid;
begin
  select id into v_business from public.businesses where owner_id = p_owner;
  if not found then
    raise exception 'no_business';
  end if;
  insert into public.payment_gateways as g (business_id, key_id, key_secret_enc, webhook_secret_enc)
  values (v_business, p_key_id, p_key_secret_enc, p_webhook_secret_enc)
  on conflict (business_id) do update
    set key_id = excluded.key_id, key_secret_enc = excluded.key_secret_enc,
        webhook_secret_enc = excluded.webhook_secret_enc,
        is_active = false, webhook_seen_at = null, created_at = now();
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (p_owner, 'payment_gateway_connected', 'businesses', v_business,
          jsonb_build_object('gateway', 'razorpay', 'test', p_key_id like 'rzp_test_%'));
  return public.gateway_status(p_owner);
end;
$$;

-- Only the webhook secret: for an owner who closed the page before copying it.
create or replace function public.gateway_new_webhook_secret(p_owner uuid, p_webhook_secret_enc text)
returns jsonb
language plpgsql set search_path = ''
as $$
begin
  update public.payment_gateways g
     set webhook_secret_enc = p_webhook_secret_enc, is_active = false, webhook_seen_at = null
    from public.businesses b
   where b.id = g.business_id and b.owner_id = p_owner;
  if not found then
    raise exception 'not_connected';
  end if;
  return public.gateway_status(p_owner);
end;
$$;

-- The owner has done the last step in Razorpay: the pay button may appear in the shop.
create or replace function public.gateway_activate(p_owner uuid)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_business uuid;
begin
  update public.payment_gateways g
     set is_active = true
    from public.businesses b
   where b.id = g.business_id and b.owner_id = p_owner
  returning g.business_id into v_business;
  if not found then
    raise exception 'not_connected';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (p_owner, 'payment_gateway_activated', 'businesses', v_business, '{"gateway": "razorpay"}');
  return public.gateway_status(p_owner);
end;
$$;

create or replace function public.gateway_disconnect(p_owner uuid)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_business uuid;
begin
  delete from public.payment_gateways g
   using public.businesses b
   where b.id = g.business_id and b.owner_id = p_owner
  returning g.business_id into v_business;
  if found then
    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (p_owner, 'payment_gateway_disconnected', 'businesses', v_business, '{"gateway": "razorpay"}');
  end if;
  return public.gateway_status(p_owner);
end;
$$;

-- For the Worker to start, or look up, the online payment of one order.
create or replace function public.gateway_for_order(p_order_id uuid)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_order   public.orders%rowtype;
  v_gateway public.payment_gateways%rowtype;
  v_due     bigint;
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'order_not_found';
  end if;
  select * into v_gateway from public.payment_gateways where business_id = v_order.business_id and is_active;
  if not found then
    raise exception 'gateway_off';
  end if;
  v_due := public.order_due_paise(v_order);
  return jsonb_build_object(
    'business_id',    v_order.business_id,
    'business_name',  (select name from public.businesses where id = v_order.business_id),
    'code',           upper(left(v_order.id::text, 6)),
    'key_id',         v_gateway.key_id,
    'key_secret_enc', v_gateway.key_secret_enc,
    'test',           v_gateway.is_test,
    'due_paise',      v_due,
    'blocked',        case when v_order.payment_claim = 'verified' or v_due = 0 then 'already_paid'
                           when v_order.status = 'cancelled' then 'order_cancelled'
                           when v_order.payment_claim = 'payment_claimed' then 'already_claimed' end,
    -- Every payment started with these keys and not finished. The newest is used again.
    'open',           (select coalesce(jsonb_agg(jsonb_build_object('id', gp.gateway_order_id, 'amount_paise', gp.amount_paise)
                                                 order by gp.created_at desc), '[]'::jsonb)
                         from (select * from public.gateway_payments
                                where order_id = p_order_id and key_id = v_gateway.key_id and payment_id is null
                                order by created_at desc limit 5) gp));
end;
$$;

create or replace function public.gateway_save_order(p_order_id uuid, p_key_id text, p_gateway_order_id text, p_amount_paise integer)
returns void
language sql set search_path = ''
as $$
  insert into public.gateway_payments (business_id, order_id, key_id, gateway_order_id, amount_paise, is_test)
  select o.business_id, o.id, p_key_id, p_gateway_order_id, p_amount_paise, p_key_id like 'rzp_test_%'
    from public.orders o where o.id = p_order_id
$$;

create or replace function public.gateway_for_webhook(p_gateway_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('business_id', business_id, 'webhook_secret_enc', webhook_secret_enc)
    from public.payment_gateways where id = p_gateway_id
$$;

-- Razorpay says that a payment was received. The Worker calls this only after it has checked
-- the signature of the webhook, or has asked Razorpay itself with the shop's keys.
-- p_event_id: the webhook's event id; null when the Worker asked Razorpay.
-- result: paid | test_paid | duplicate | unknown_order | amount_mismatch.
create or replace function public.gateway_confirm(
  p_business_id      uuid,
  p_event_id         text,
  p_gateway_order_id text,
  p_payment_id       text,
  p_amount_paise     bigint
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_payment public.gateway_payments%rowtype;
  v_order   public.orders%rowtype;
  v_saved   boolean := false;
begin
  if p_event_id is not null then
    update public.payment_gateways set webhook_seen_at = now() where business_id = p_business_id;
    insert into public.gateway_events (business_id, event_id) values (p_business_id, p_event_id)
    on conflict do nothing;
    if not found then
      return jsonb_build_object('result', 'duplicate');
    end if;
  end if;

  select * into v_payment from public.gateway_payments
   where gateway_order_id = p_gateway_order_id and business_id = p_business_id
     for update;
  if not found then -- the shop also uses its Razorpay account for something else
    return jsonb_build_object('result', 'unknown_order');
  end if;
  if v_payment.payment_id is not null then
    return jsonb_build_object('result', 'duplicate', 'order_id', v_payment.order_id);
  end if;
  if p_amount_paise is distinct from v_payment.amount_paise::bigint then
    return jsonb_build_object('result', 'amount_mismatch', 'order_id', v_payment.order_id);
  end if;

  update public.gateway_payments set payment_id = p_payment_id, paid_at = now() where id = v_payment.id;
  if v_payment.is_test then -- no real money: the order stays unpaid
    return jsonb_build_object('result', 'test_paid', 'order_id', v_payment.order_id);
  end if;

  update public.orders
     set payment_claim = 'verified', gateway_payment_id = p_payment_id, payment_verified_at = now(), payment_verified_by = null
   where id = v_payment.order_id
  returning * into v_order;
  if v_order.customer_id is not null then
    -- The money has arrived, so it is always recorded in full: udhaar then shows an
    -- advance if the order had already been paid another way.
    begin
      insert into public.payments (business_id, customer_id, order_id, amount_paise, method, note)
      values (v_order.business_id, v_order.customer_id, v_order.id, v_payment.amount_paise, 'other',
              'Order #' || upper(left(v_order.id::text, 6)) || ' · Razorpay ' || p_payment_id);
      v_saved := true;
    exception when raise_exception then
      null; -- the free plan's payment ceiling is full: the order is still marked paid
    end;
  end if;
  if not v_saved then
    update public.orders set payment_status = 'paid' where id = v_order.id;
  end if;
  return jsonb_build_object('result', 'paid', 'order_id', v_order.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Emails: the shop's link, online payment, and "payment received" for the owner
-- ---------------------------------------------------------------------------

alter table public.notification_log drop constraint if exists notification_log_kind_check;
alter table public.notification_log add constraint notification_log_kind_check
  check (kind in ('order_placed_owner', 'order_placed_customer', 'payment_claimed', 'payment_verified',
                  'payment_received_owner', 'order_confirmed', 'order_delivered', 'order_cancelled'));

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
           'paid_online',    o.gateway_payment_id is not null,
           'online_payment', (select case when g.is_test then 'test' else 'live' end
                                from public.payment_gateways g where g.business_id = b.id and g.is_active))
    from public.orders o
    join public.businesses b on b.id = o.business_id
    left join auth.users u on u.id = b.owner_id
   where o.id = p_order_id
     and (p_owner is null or b.owner_id = p_owner)
$$;

-- ---------------------------------------------------------------------------
-- 4. The shop page: profile, opening hours and whether online payment is on
-- ---------------------------------------------------------------------------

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
    'online_payment', (select case when g.is_test then 'test' else 'live' end
                         from public.payment_gateways g where g.business_id = b.id and g.is_active),
    'products', case when b.is_open and b.type <> 'service' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'price_paise', p.price_paise,
               'unit', p.unit, 'image_path', p.image_path)
             order by p.sort_order, p.name)
        from (select * from public.products
               where business_id = b.id and is_available
               order by sort_order, name
               limit 500) p), '[]'::jsonb)
    else '[]'::jsonb end)
  from public.businesses b
  where b.slug = p_slug
$$;

-- Links for sitemap.xml: only shops that are ready for visitors and have not switched
-- "Google par dikhao" off. Only links, no names or numbers, and only for the Worker.
create or replace function public.sitemap_shops()
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(s.slug order by s.slug), '[]'::jsonb)
    from (select b.slug from public.businesses b
           where b.list_in_search and b.is_open
             and (b.type = 'service'
                  or exists (select 1 from public.products p where p.business_id = b.id and p.is_available))
           order by b.created_at
           limit 40000) s
$$;

-- ---------------------------------------------------------------------------
-- 5. Dashboard. Both run with the caller's rights, so RLS applies.
-- ---------------------------------------------------------------------------

create or replace function public.dashboard_home(p_business_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  with t as (select (now() at time zone 'Asia/Kolkata')::date as today)
  select jsonb_build_object(
    'orders_today',      (select count(*) from public.orders o
                           where o.business_id = p_business_id and o.status <> 'cancelled'
                             and o.created_at >= t.today::timestamp at time zone 'Asia/Kolkata'),
    'payments_to_check', (select count(*) from public.orders o
                           where o.business_id = p_business_id and o.payment_claim = 'payment_claimed'),
    'dues_today',        (select count(*) from public.due_items d
                            join public.customers c on c.id = d.customer_id
                           where d.business_id = p_business_id and d.status in ('pending', 'sent', 'snoozed')
                             and d.due_date <= t.today and not c.opt_out_reminders),
    'customers',         (select count(*) from public.customers c where c.business_id = p_business_id),
    -- Orders (not cancelled) and finished jobs of this month.
    'month_sales_paise', (select coalesce(sum(o.total_paise), 0) from public.orders o
                           where o.business_id = p_business_id and o.status <> 'cancelled'
                             and o.created_at >= date_trunc('month', t.today::timestamp) at time zone 'Asia/Kolkata')
                       + (select coalesce(sum(j.amount_paise), 0) from public.jobs j
                           where j.business_id = p_business_id and j.status = 'done'
                             and j.done_on >= date_trunc('month', t.today::timestamp)::date))
  from t
$$;

-- When a customer last bought the product of a reorder reminder (for the WhatsApp message).
create or replace function public.due_last_bought(p_due_ids uuid[])
returns table (due_id uuid, last_on date)
language sql stable set search_path = ''
as $$
  select d.id, max((o.created_at at time zone 'Asia/Kolkata')::date)
    from public.due_items d
    join public.orders o on o.customer_id = d.customer_id and o.business_id = d.business_id
                        and o.status <> 'cancelled'
                        and o.items @> jsonb_build_array(jsonb_build_object('product_id', d.source_id))
   where d.id = any (p_due_ids[1:500]) and d.kind = 'reorder'
   group by d.id
$$;

-- ---------------------------------------------------------------------------
-- 6. Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  public.gateway_status(uuid),
  public.gateway_connect(uuid, text, text, text),
  public.gateway_new_webhook_secret(uuid, text),
  public.gateway_activate(uuid),
  public.gateway_disconnect(uuid),
  public.gateway_for_order(uuid),
  public.gateway_save_order(uuid, text, text, integer),
  public.gateway_for_webhook(uuid),
  public.gateway_confirm(uuid, text, text, text, bigint),
  public.sitemap_shops(),
  public.dashboard_home(uuid),
  public.due_last_bought(uuid[])
from public, anon, authenticated;

grant execute on function
  public.gateway_status(uuid),
  public.gateway_connect(uuid, text, text, text),
  public.gateway_new_webhook_secret(uuid, text),
  public.gateway_activate(uuid),
  public.gateway_disconnect(uuid),
  public.gateway_for_order(uuid),
  public.gateway_save_order(uuid, text, text, integer),
  public.gateway_for_webhook(uuid),
  public.gateway_confirm(uuid, text, text, text, bigint),
  public.sitemap_shops()
to service_role;

grant execute on function
  public.dashboard_home(uuid),
  public.due_last_bought(uuid[])
to authenticated;

commit;
