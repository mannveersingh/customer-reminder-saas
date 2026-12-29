-- 0011_shop_insights: the shop page as the shop's own website, visits, the daily to-do list and
-- reports. Run after 0010 in the Supabase SQL editor, BEFORE deploying the app version that needs
-- it. The app version before it keeps working after this file has run. Running it twice is safe.

begin;

-- ---------------------------------------------------------------------------
-- 1. The shop page: owner, about, colour, social links, location
-- ---------------------------------------------------------------------------

alter table public.businesses
  add column if not exists tagline          text,
  add column if not exists about            text,
  add column if not exists owner_name       text,
  add column if not exists owner_photo_path text,
  add column if not exists theme            text not null default 'green',
  add column if not exists instagram_url    text,
  add column if not exists facebook_url     text,
  add column if not exists youtube_url      text,
  add column if not exists x_url            text,
  add column if not exists maps_url         text,
  add column if not exists pincode          text,
  add column if not exists lat              double precision,
  add column if not exists lng              double precision;

alter table public.businesses
  drop constraint if exists businesses_tagline_check,
  drop constraint if exists businesses_about_check,
  drop constraint if exists businesses_owner_name_check,
  drop constraint if exists businesses_owner_photo_path_check,
  drop constraint if exists businesses_theme_check,
  drop constraint if exists businesses_instagram_url_check,
  drop constraint if exists businesses_facebook_url_check,
  drop constraint if exists businesses_youtube_url_check,
  drop constraint if exists businesses_x_url_check,
  drop constraint if exists businesses_maps_url_check,
  drop constraint if exists businesses_pincode_check,
  drop constraint if exists businesses_place_check;
alter table public.businesses
  add constraint businesses_tagline_check check (char_length(tagline) between 1 and 80),
  add constraint businesses_about_check check (char_length(about) between 1 and 500),
  add constraint businesses_owner_name_check check (char_length(owner_name) between 1 and 60),
  add constraint businesses_owner_photo_path_check check (
    owner_photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$' and split_part(owner_photo_path, '/', 1) = id::text),
  -- Keep in step with THEMES in apps/web/src/lib/themes.ts.
  add constraint businesses_theme_check check (theme in ('green', 'blue', 'red', 'orange', 'purple', 'pink', 'teal', 'brown')),
  -- Only the real sites, only https. Same rules as in apps/web/src/lib/links.ts.
  add constraint businesses_instagram_url_check check (
    instagram_url ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._/?=&%-]{1,200}$'),
  add constraint businesses_facebook_url_check check (
    facebook_url ~ '^https://((www|m|web)\.)?(facebook|fb)\.com/[A-Za-z0-9._/?=&%-]{1,200}$'),
  add constraint businesses_youtube_url_check check (
    youtube_url ~ '^https://(((www|m)\.)?youtube\.com|youtu\.be)/[A-Za-z0-9._/?=&%@-]{1,200}$'),
  add constraint businesses_x_url_check check (
    x_url ~ '^https://((www|mobile)\.)?(x|twitter)\.com/[A-Za-z0-9_/?=&%-]{1,200}$'),
  add constraint businesses_maps_url_check check (
    maps_url ~ '^https://(maps\.app\.goo\.gl/|goo\.gl/maps/|(www\.)?google\.(com|co\.in)/maps[/?]|maps\.google\.(com|co\.in)/)[^\s<>"''\\]+$'
    and char_length(maps_url) <= 500),
  add constraint businesses_pincode_check check (pincode ~ '^[1-9][0-9]{5}$'),
  add constraint businesses_place_check check (
    (lat is null) = (lng is null) and lat between -90 and 90 and lng between -180 and 180);

grant update (tagline, about, owner_name, owner_photo_path, theme, instagram_url, facebook_url, youtube_url,
              x_url, maps_url, pincode, lat, lng)
  on public.businesses to authenticated; -- the owner only, by RLS

-- Products: price_paise stays the price the customer pays. mrp_paise is the crossed-out price.
alter table public.products
  add column if not exists category  text,
  add column if not exists mrp_paise integer,
  add column if not exists food_type text,
  add column if not exists few_left  boolean not null default false;
alter table public.products
  drop constraint if exists products_category_check,
  drop constraint if exists products_mrp_check,
  drop constraint if exists products_food_type_check;
alter table public.products
  add constraint products_category_check check (char_length(category) between 1 and 40),
  add constraint products_mrp_check check (mrp_paise > price_paise),
  add constraint products_food_type_check check (food_type in ('veg', 'nonveg'));

-- The link in the address may be an older one of the shop (0010): "slug" is the current one, and
-- the page then moves there.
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

-- ---------------------------------------------------------------------------
-- 2. Visits to the shop page
--
--    What is kept: the day, the shop, the product that was opened, and a random number that the
--    shop's own page made for that browser. The number is different in every shop, so nobody can
--    follow a person from one shop to another. Never an IP address, device or browser name.
--    When that browser places an order, the visits also carry the customer; not for customers
--    who said STOP. After 90 days only daily counts stay.
-- ---------------------------------------------------------------------------

create table if not exists public.shop_visits (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  day         date not null default (now() at time zone 'Asia/Kolkata')::date,
  visitor     uuid not null,
  product_id  uuid references public.products (id) on delete cascade, -- null: the page itself
  customer_id uuid references public.customers (id) on delete set null,
  created_at  timestamptz not null default now()
);
-- One row per visitor, day and product. It also makes the counts below fast.
create unique index if not exists shop_visits_once on public.shop_visits
  (business_id, day, visitor, (coalesce(product_id, '00000000-0000-0000-0000-000000000000')));
create index if not exists shop_visits_visitor on public.shop_visits (business_id, visitor);
create index if not exists shop_visits_customer on public.shop_visits (customer_id) where customer_id is not null;
create index if not exists shop_visits_product on public.shop_visits (product_id) where product_id is not null;
create index if not exists shop_visits_day on public.shop_visits (day);

create table if not exists public.shop_daily (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day         date not null,
  visitors    integer not null,
  repeats     integer not null, -- of these, seen on an earlier day too
  primary key (business_id, day)
);
create table if not exists public.product_daily (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day         date not null,
  product_id  uuid not null references public.products (id) on delete cascade,
  viewers     integer not null,
  primary key (business_id, day, product_id)
);
create index if not exists product_daily_product on public.product_daily (product_id);

alter table public.shop_visits   enable row level security;
alter table public.shop_daily    enable row level security;
alter table public.product_daily enable row level security;
-- No policies on purpose: the shop sees counts, through shop_activity() below. Nobody reads rows.
revoke all on public.shop_visits, public.shop_daily, public.product_daily from anon, authenticated, service_role;

-- Only the Worker calls these two (after its rate limit).
create or replace function public.record_visit(p_business_id uuid, p_visitor uuid, p_product_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not exists (select 1 from public.businesses where id = p_business_id)
     or (p_product_id is not null
         and not exists (select 1 from public.products where id = p_product_id and business_id = p_business_id)) then
    return;
  end if;
  -- A ceiling per shop and day, so made-up visits can't fill the database.
  if (select count(*) from public.shop_visits where business_id = p_business_id and day = v_today) >= 5000 then
    return;
  end if;
  insert into public.shop_visits (business_id, visitor, product_id, customer_id)
  values (p_business_id, p_visitor, p_product_id,
          (select customer_id from public.shop_visits
            where business_id = p_business_id and visitor = p_visitor and customer_id is not null
            order by id desc limit 1))
  on conflict do nothing;
end;
$$;

-- An order was placed from this browser: its visits belong to that customer.
create or replace function public.link_visitor(p_order_id uuid, p_visitor uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.shop_visits v
     set customer_id = c.id
    from public.orders o
    join public.customers c on c.id = o.customer_id and not c.opt_out_reminders
   where o.id = p_order_id and o.created_at > now() - interval '1 hour'
     and v.business_id = o.business_id and v.visitor = p_visitor
$$;

-- STOP also means: no more visits next to this customer's name.
create or replace function public.forget_visits()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.shop_visits set customer_id = null where customer_id = new.id;
  return null;
end;
$$;
drop trigger if exists customers_forget_visits on public.customers;
create trigger customers_forget_visits after update of opt_out_reminders on public.customers
  for each row when (new.opt_out_reminders) execute function public.forget_visits();

-- Once a day, by the Worker: visits older than 90 days become daily counts.
create or replace function public.daily_cleanup()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_until   date := (now() at time zone 'Asia/Kolkata')::date - 90;
  v_visits  integer;
  v_invites integer;
  v_log     integer;
begin
  insert into public.shop_daily (business_id, day, visitors, repeats)
  select v.business_id, v.day, count(*),
         count(*) filter (where exists (select 1 from public.shop_visits e
                                         where e.business_id = v.business_id and e.visitor = v.visitor and e.day < v.day))
    from public.shop_visits v
   where v.day < v_until and v.product_id is null
   group by v.business_id, v.day
  on conflict do nothing;
  insert into public.product_daily (business_id, day, product_id, viewers)
  select business_id, day, product_id, count(*)
    from public.shop_visits
   where day < v_until and product_id is not null
   group by business_id, day, product_id
  on conflict do nothing;
  delete from public.shop_visits where day < v_until;
  get diagnostics v_visits = row_count;

  delete from public.staff_invites where expires_at < now() - interval '30 days';
  get diagnostics v_invites = row_count;
  -- The log of daily work: one year. Links, UPI IDs, staff and plans stay.
  delete from public.audit_log
   where created_at < now() - interval '1 year'
     and entity in ('products', 'orders', 'payments', 'due_items', 'customers', 'assets', 'jobs');
  get diagnostics v_log = row_count;
  return jsonb_build_object('visits', v_visits, 'invites', v_invites, 'log', v_log);
end;
$$;

-- What the shop sees: owner and manager. Only counts. p_days: how far back the products go.
create or replace function public.shop_activity(p_business_id uuid, p_days integer default 7)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from  date := v_today - (least(greatest(coalesce(p_days, 7), 1), 90) - 1);
begin
  if p_business_id not in (select public.member_business_ids('manager')) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'today', (select count(*) from public.shop_visits
               where business_id = p_business_id and day = v_today and product_id is null),
    'today_repeats', (select count(*) from public.shop_visits v
                       where v.business_id = p_business_id and v.day = v_today and v.product_id is null
                         and exists (select 1 from public.shop_visits e
                                      where e.business_id = v.business_id and e.visitor = v.visitor and e.day < v.day)),
    'visitors', (select count(distinct visitor) from public.shop_visits
                  where business_id = p_business_id and day >= v_from and product_id is null),
    'repeats', (select count(*) from (select 1 from public.shop_visits
                  where business_id = p_business_id and product_id is null
                  group by visitor having count(*) > 1 and max(day) >= v_from) r),
    'days', (select jsonb_agg(jsonb_build_object('day', d::date, 'visitors',
                      (select count(*) from public.shop_visits
                        where business_id = p_business_id and day = d::date and product_id is null)) order by d)
               from generate_series(v_today - 6, v_today, interval '1 day') d),
    'products', (select coalesce(jsonb_agg(to_jsonb(t) order by t.viewers desc, t.name), '[]'::jsonb)
                   from (select p.id, p.name, count(distinct v.visitor) as viewers
                           from public.shop_visits v join public.products p on p.id = v.product_id
                          where v.business_id = p_business_id and v.day >= v_from
                          group by p.id, p.name order by 3 desc, 2 limit 10) t));
end;
$$;

-- When a customer last opened the shop page. Null when not known.
create or replace function public.customer_last_visit(p_customer_id uuid)
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select max(v.created_at) from public.shop_visits v
    join public.customers c on c.id = v.customer_id
   where v.customer_id = p_customer_id and not c.opt_out_reminders
     and c.business_id in (select public.member_business_ids('manager'))
$$;

-- ---------------------------------------------------------------------------
-- 3. "Aaj ka kaam": two lists that need some arithmetic. The rest (payments to check, new
--    orders, reminders due) the app reads itself. Both run with the caller's rights: RLS.
--    Customers who said STOP are never in either list.
-- ---------------------------------------------------------------------------

-- Udhaar older than 7 days: what was billed until 7 days ago, minus everything paid since.
-- Not again within 7 days of a payment reminder or "Abhi nahi", and not when one is planned.
create or replace function public.old_udhaar(p_business_id uuid)
returns table (customer_id uuid, name text, phone text, balance_paise bigint, old_paise bigint, since date)
language sql stable set search_path = ''
as $$
  with t as (select (now() at time zone 'Asia/Kolkata')::date as today),
  bills as (
    select o.customer_id, o.total_paise as paise, (o.created_at at time zone 'Asia/Kolkata')::date as on_day
      from public.orders o where o.business_id = p_business_id and o.status = 'delivered' and o.customer_id is not null
    union all
    select j.customer_id, j.amount_paise, coalesce(j.done_on, (j.created_at at time zone 'Asia/Kolkata')::date)
      from public.jobs j where j.business_id = p_business_id and j.status = 'done'
  ),
  billed as (
    select b.customer_id, sum(b.paise) as paise,
           sum(b.paise) filter (where b.on_day <= t.today - 7) as old_paise,
           max(b.on_day) filter (where b.on_day <= t.today - 7) as since
      from bills b, t group by b.customer_id
  )
  select c.id, c.name, c.phone, b.paise - p.paid, b.old_paise - p.paid, b.since
    from billed b
    join public.customers c on c.id = b.customer_id and not c.opt_out_reminders
    cross join t
    cross join lateral (select coalesce(sum(y.amount_paise), 0) as paid from public.payments y where y.customer_id = c.id) p
   where b.old_paise > p.paid
     and not exists (select 1 from public.due_items d
                      where d.customer_id = c.id and d.kind = 'payment'
                        and (d.sent_at > now() - interval '7 days'
                             or d.status in ('pending', 'snoozed') -- a reminder is already planned
                             or (d.status = 'dismissed' and d.created_at > now() - interval '7 days'))) -- "Abhi nahi"
   order by b.since, b.old_paise - p.paid desc
   limit 20
$$;

-- Customers with an order before, but none for 30 days or more (and not longer than a year).
-- Not again within 30 days of any reminder. The most recent ones first: they come back easiest.
create or replace function public.lapsed_customers(p_business_id uuid)
returns table (customer_id uuid, name text, phone text, last_on date, orders bigint)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.phone, x.last_on, x.orders
    from (select o.customer_id, max((o.created_at at time zone 'Asia/Kolkata')::date) as last_on, count(*) as orders
            from public.orders o
           where o.business_id = p_business_id and o.status <> 'cancelled' and o.customer_id is not null
           group by o.customer_id) x
    join public.customers c on c.id = x.customer_id and not c.opt_out_reminders
   where x.last_on between (now() at time zone 'Asia/Kolkata')::date - 365 and (now() at time zone 'Asia/Kolkata')::date - 30
     and not exists (select 1 from public.due_items d
                      where d.customer_id = c.id
                        and (d.sent_at > now() - interval '30 days'
                             or d.status in ('pending', 'snoozed')
                             or (d.status = 'dismissed' and d.created_at > now() - interval '30 days')))
   order by x.last_on desc, x.orders desc
   limit 10
$$;

-- ---------------------------------------------------------------------------
-- 4. Reports for one month. Runs with the caller's rights: RLS.
--    came_back: orders by customers who got a reminder in the 7 days before the order.
-- ---------------------------------------------------------------------------

create or replace function public.month_report(p_business_id uuid, p_month date)
returns jsonb
language sql stable set search_path = ''
as $$
  with m as (
    select date_trunc('month', p_month::timestamp) as first,
           date_trunc('month', p_month::timestamp) at time zone 'Asia/Kolkata' as t0,
           (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'Asia/Kolkata' as t1
  ),
  o as (
    select o.* from public.orders o, m
     where o.business_id = p_business_id and o.status <> 'cancelled' and o.created_at >= m.t0 and o.created_at < m.t1
  ),
  j as (
    select j.* from public.jobs j, m
     where j.business_id = p_business_id and j.status = 'done'
       and j.done_on >= m.first::date and j.done_on < (m.first + interval '1 month')::date
  ),
  buyers as (select distinct customer_phone from o),
  back as (
    select o.id, o.total_paise from o
     where exists (select 1 from public.due_items d
                    where d.customer_id = o.customer_id and d.sent_at < o.created_at and d.sent_at > o.created_at - interval '7 days')
  )
  select jsonb_build_object(
    'orders',       (select count(*) from o),
    'orders_paise', (select coalesce(sum(total_paise), 0) from o),
    'jobs',         (select count(*) from j),
    'jobs_paise',   (select coalesce(sum(amount_paise), 0) from j),
    'received_paise', (select coalesce(sum(p.amount_paise), 0) from public.payments p, m
                        where p.business_id = p_business_id and p.paid_on >= m.first::date
                          and p.paid_on < (m.first + interval '1 month')::date),
    'buyers',       (select count(*) from buyers),
    -- Customers of this month who have ordered at least twice until the end of the month.
    'repeat_buyers', (select count(*) from buyers b, m
                       where (select count(*) from public.orders a
                               where a.business_id = p_business_id and a.customer_phone = b.customer_phone
                                 and a.status <> 'cancelled' and a.created_at < m.t1) > 1),
    'reminders_sent', (select count(*) from public.due_items d, m
                        where d.business_id = p_business_id and d.sent_at >= m.t0 and d.sent_at < m.t1),
    'came_back',    (select count(*) from back),
    'came_back_paise', (select coalesce(sum(total_paise), 0) from back),
    'products',     (select coalesce(jsonb_agg(to_jsonb(t) order by t.paise desc, t.name), '[]'::jsonb)
                       from (select max(i ->> 'name') as name, sum((i ->> 'qty')::integer) as qty, sum((i ->> 'line_paise')::bigint) as paise
                               from o, jsonb_array_elements(o.items) i
                              group by coalesce(i ->> 'product_id', i ->> 'name') order by 3 desc limit 20) t),
    'months',       (select jsonb_agg(jsonb_build_object('month', s::date, 'paise',
                         (select coalesce(sum(a.total_paise), 0) from public.orders a
                           where a.business_id = p_business_id and a.status <> 'cancelled'
                             and a.created_at >= s at time zone 'Asia/Kolkata'
                             and a.created_at < (s + interval '1 month') at time zone 'Asia/Kolkata')
                       + (select coalesce(sum(b.amount_paise), 0) from public.jobs b
                           where b.business_id = p_business_id and b.status = 'done'
                             and b.done_on >= s::date and b.done_on < (s + interval '1 month')::date)) order by s)
                       from m, generate_series(m.first - interval '5 months', m.first, interval '1 month') s))
$$;

-- ---------------------------------------------------------------------------
-- 5. Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  public.record_visit(uuid, uuid, uuid), public.link_visitor(uuid, uuid), public.forget_visits(), public.daily_cleanup(),
  public.shop_activity(uuid, integer), public.customer_last_visit(uuid),
  public.old_udhaar(uuid), public.lapsed_customers(uuid), public.month_report(uuid, date)
from public, anon, authenticated;
grant execute on function
  public.record_visit(uuid, uuid, uuid), public.link_visitor(uuid, uuid), public.daily_cleanup()
to service_role;
grant execute on function
  public.shop_activity(uuid, integer), public.customer_last_visit(uuid),
  public.old_udhaar(uuid), public.lapsed_customers(uuid), public.month_report(uuid, date)
to authenticated;

commit;
