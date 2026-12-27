-- 0001_init: schema, Row Level Security and plan limits.
-- Run once, in the Supabase SQL editor or with `supabase db push`.
-- Money is integer paise. Phone numbers are 10-digit Indian mobiles.
--
-- Access is controlled by two layers, and both must allow a request:
--   1. Grants: which role may touch which table and which columns.
--   2. Row Level Security (RLS): which rows that role may see or change.

begin;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'owner' check (role in ('owner', 'admin')),
  created_at timestamptz not null default now()
);

create table public.businesses (
  id              uuid primary key default gen_random_uuid(),
  -- No cascade: deleting a user who still owns a business is blocked.
  owner_id        uuid not null references auth.users (id),
  name            text not null check (char_length(name) between 1 and 100),
  -- Keep the reserved list in step with the app's Zod schema.
  slug            text not null unique check (
                    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
                    and char_length(slug) between 3 and 50
                    and slug not in ('admin', 'api', 'app', 'assets', 'auth', 'dashboard',
                                     'health', 'help', 'home', 'login', 'logout', 'public',
                                     'settings', 'shop', 'signup', 'static', 'support', 'www')
                  ),
  type            text not null check (type in ('shop', 'service', 'both')),
  whatsapp_number text check (whatsapp_number ~ '^[6-9][0-9]{9}$'),
  upi_id          text check (upi_id ~ '^[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*$'
                              and char_length(upi_id) <= 100),
  city            text check (char_length(city) <= 100),
  plan            text not null default 'free' check (plan in ('free', 'lite', 'pro')),
  plan_expires_at timestamptz,
  is_open         boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on public.businesses (owner_id);

-- Child tables reference customers and assets by (id, business_id), so a row can
-- never point at another business's customer. RLS alone does not check that.

create table public.customers (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 100),
  phone             text not null check (phone ~ '^[6-9][0-9]{9}$'),
  address           text check (char_length(address) <= 500),
  notes             text check (char_length(notes) <= 1000),
  opt_out_reminders boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (business_id, phone),
  unique (id, business_id)
);

create table public.products (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 100),
  price_paise  integer not null check (price_paise >= 0),
  unit         text check (char_length(unit) <= 20),
  image_url    text check (image_url ~ '^https://' and char_length(image_url) <= 500),
  reorder_days integer check (reorder_days > 0),
  is_available boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);
create index on public.products (business_id, sort_order);

create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses (id) on delete cascade,
  customer_id    uuid,
  customer_name  text not null check (char_length(customer_name) between 1 and 100),
  customer_phone text not null check (customer_phone ~ '^[6-9][0-9]{9}$'),
  items          jsonb not null check (jsonb_typeof(items) = 'array'),
  total_paise    integer not null check (total_paise >= 0),
  status         text not null default 'new'
                 check (status in ('new', 'confirmed', 'delivered', 'cancelled')),
  payment_status text not null default 'pending'
                 check (payment_status in ('pending', 'paid', 'partial')),
  created_at     timestamptz not null default now(),
  foreign key (customer_id, business_id) references public.customers (id, business_id)
    on delete set null (customer_id)
);
create index on public.orders (business_id, created_at);
create index on public.orders (business_id, customer_phone);
create index on public.orders (customer_id);

create table public.assets (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses (id) on delete cascade,
  customer_id    uuid not null,
  type           text not null check (char_length(type) between 1 and 50),
  brand          text check (char_length(brand) <= 100),
  model          text check (char_length(model) <= 100),
  installed_on   date,
  amc_expires_on date,
  created_at     timestamptz not null default now(),
  unique (id, business_id),
  foreign key (customer_id, business_id) references public.customers (id, business_id)
    on delete cascade
);
create index on public.assets (business_id);
create index on public.assets (customer_id);

create table public.jobs (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses (id) on delete cascade,
  customer_id    uuid not null,
  asset_id       uuid,
  title          text not null check (char_length(title) between 1 and 200),
  scheduled_on   date,
  status         text not null default 'pending' check (status in ('pending', 'done', 'cancelled')),
  amount_paise   integer not null default 0 check (amount_paise >= 0),
  payment_status text not null default 'pending'
                 check (payment_status in ('pending', 'paid', 'partial')),
  created_at     timestamptz not null default now(),
  foreign key (customer_id, business_id) references public.customers (id, business_id)
    on delete cascade,
  foreign key (asset_id, business_id) references public.assets (id, business_id)
    on delete set null (asset_id)
);
create index on public.jobs (business_id, scheduled_on);
create index on public.jobs (customer_id);
create index on public.jobs (asset_id);

create table public.due_items (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null,
  kind        text not null check (kind in ('reorder', 'service', 'amc', 'payment', 'custom')),
  title       text not null check (char_length(title) between 1 and 200),
  due_date    date not null,
  status      text not null default 'pending'
              check (status in ('pending', 'sent', 'done', 'snoozed', 'dismissed')),
  source_id   uuid, -- the order, job or asset behind this item (no FK: several tables)
  created_at  timestamptz not null default now(),
  foreign key (customer_id, business_id) references public.customers (id, business_id)
    on delete cascade
);
create index on public.due_items (business_id, due_date);
create index on public.due_items (customer_id);

create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  customer_id  uuid not null,
  amount_paise integer not null check (amount_paise > 0),
  method       text not null check (method in ('cash', 'upi', 'other')),
  note         text check (char_length(note) <= 500),
  paid_on      date not null default (now() at time zone 'Asia/Kolkata')::date, -- today in India
  created_at   timestamptz not null default now(),
  -- No cascade: a customer with payment history cannot be deleted by accident.
  foreign key (customer_id, business_id) references public.customers (id, business_id)
);
create index on public.payments (business_id, paid_on);
create index on public.payments (customer_id);

create table public.plan_payments (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  plan         text not null check (plan in ('lite', 'pro')),
  amount_paise integer not null check (amount_paise > 0),
  method       text check (char_length(method) <= 30),
  reference    text check (char_length(reference) <= 100),
  status       text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  created_at   timestamptz not null default now()
);
create index on public.plan_payments (business_id);

create table public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid, -- null when changed from the SQL editor or with service_role
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  details    jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions
-- security definer: they read tables regardless of the caller's RLS.
-- The empty search_path stops another schema from hijacking a name.
-- ---------------------------------------------------------------------------

create function public.current_business_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.businesses where owner_id = auth.uid()
$$;

create function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- ---------------------------------------------------------------------------
-- Profile for every new user (always 'owner'; never taken from signup data)
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who already existed before this migration.
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Plan limits
--   free: 50 customers, 20 products, 30 orders per calendar month (India time)
--   lite: 500 customers, 200 products, no order limit
--   pro : no limits
-- An expired plan gets the free limits. Nothing is ever deleted.
-- ---------------------------------------------------------------------------

-- The monthly order limit counts created_at, so clients must not choose it.
create function public.stamp_order_created_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger orders_stamp_created_at
  before insert or update on public.orders
  for each row execute function public.stamp_order_created_at();

create function public.enforce_plan_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan  text;
  v_limit integer;
  v_count integer;
begin
  if tg_op = 'UPDATE' then
    if new.business_id = old.business_id then
      return null;
    end if;
  end if;

  -- Lock the business row so two inserts at the same moment cannot both pass.
  select case when b.plan_expires_at < now() then 'free' else b.plan end
    into v_plan
    from public.businesses b
   where b.id = new.business_id
     for no key update;

  v_limit := case tg_table_name
    when 'customers' then case v_plan when 'free' then 50 when 'lite' then 500 end
    when 'products'  then case v_plan when 'free' then 20 when 'lite' then 200 end
    when 'orders'    then case v_plan when 'free' then 30 end
  end;

  if v_limit is null then
    return null; -- no limit
  end if;

  if tg_table_name = 'customers' then
    select count(*) into v_count from public.customers c where c.business_id = new.business_id;
  elsif tg_table_name = 'products' then
    select count(*) into v_count from public.products p where p.business_id = new.business_id;
  else
    select count(*) into v_count from public.orders o
     where o.business_id = new.business_id
       and o.created_at >= date_trunc('month', now(), 'Asia/Kolkata');
  end if;

  if v_count > v_limit then
    raise exception 'Plan limit reached: the % plan allows % %. Upgrade your plan to add more.',
      v_plan, v_limit,
      case tg_table_name when 'orders' then 'orders per month' else tg_table_name end;
  end if;

  return null;
end;
$$;

-- AFTER triggers, so an upsert that only updates an existing row is not blocked.
create trigger customers_plan_limit
  after insert or update of business_id on public.customers
  for each row execute function public.enforce_plan_limit();

create trigger products_plan_limit
  after insert or update of business_id on public.products
  for each row execute function public.enforce_plan_limit();

create trigger orders_plan_limit
  after insert or update of business_id on public.orders
  for each row execute function public.enforce_plan_limit();

-- ---------------------------------------------------------------------------
-- Admin actions and audit log
-- Every change to a plan or a plan payment status is logged by trigger, whether
-- it came from an admin, service_role or the SQL editor.
-- ---------------------------------------------------------------------------

create function public.audit_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), tg_argv[0], tg_table_name, new.id,
          jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)));
  return null;
end;
$$;

create trigger businesses_audit_plan
  after update on public.businesses
  for each row
  when (old.plan is distinct from new.plan
        or old.plan_expires_at is distinct from new.plan_expires_at)
  execute function public.audit_change('business_plan_changed');

create trigger plan_payments_audit_status
  after update on public.plan_payments
  for each row
  when (old.status is distinct from new.status)
  execute function public.audit_change('plan_payment_status_changed');

-- The only way for an admin (a logged-in user) to change a plan.
create function public.admin_set_business_plan(
  p_business_id uuid,
  p_plan        text,
  p_expires_at  timestamptz -- null = never expires
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = 'insufficient_privilege';
  end if;

  update public.businesses
     set plan = p_plan, plan_expires_at = p_expires_at
   where id = p_business_id;

  if not found then
    raise exception 'Business not found';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security: enabled everywhere. No policy means no rows.
-- ---------------------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.businesses    enable row level security;
alter table public.customers     enable row level security;
alter table public.products      enable row level security;
alter table public.orders        enable row level security;
alter table public.assets        enable row level security;
alter table public.jobs          enable row level security;
alter table public.due_items     enable row level security;
alter table public.payments      enable row level security;
alter table public.plan_payments enable row level security;
alter table public.audit_log     enable row level security; -- no policies on purpose

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy businesses_select on public.businesses
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy businesses_insert on public.businesses
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy businesses_update on public.businesses
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy customers_owner on public.customers
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

create policy products_owner on public.products
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

create policy orders_owner on public.orders
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

create policy assets_owner on public.assets
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

create policy jobs_owner on public.jobs
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

create policy due_items_owner on public.due_items
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

create policy payments_owner on public.payments
  for all to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));

-- plan_payments is stricter than the other tables: an owner may submit a pending
-- payment but must never be able to mark it verified.
create policy plan_payments_select on public.plan_payments
  for select to authenticated
  using (business_id in (select public.current_business_ids()) or (select public.is_admin()));

create policy plan_payments_insert on public.plan_payments
  for insert to authenticated
  with check (business_id in (select public.current_business_ids()) and status = 'pending');

create policy plan_payments_admin_update on public.plan_payments
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Public views: the only data anon can read.
-- They run with their owner's rights, so they skip RLS on purpose. Supabase's
-- Security Advisor flags this; it is expected. Add columns with care.
-- ---------------------------------------------------------------------------

create view public.public_businesses as
  select id, name, slug, type, whatsapp_number, upi_id, is_open, plan
    from public.businesses;

create view public.public_products as
  select p.id, p.business_id, p.name, p.price_paise, p.unit, p.image_url, p.sort_order
    from public.products p
    join public.businesses b on b.id = p.business_id
   where b.is_open and p.is_available;

-- ---------------------------------------------------------------------------
-- Grants
-- Start from nothing (Supabase's default grants differ between old and new
-- projects), then give each role only what it needs.
-- ---------------------------------------------------------------------------

revoke all on
  public.profiles, public.businesses, public.customers, public.products, public.orders,
  public.assets, public.jobs, public.due_items, public.payments, public.plan_payments,
  public.audit_log, public.public_businesses, public.public_products
from anon, authenticated, service_role;

-- anon (not logged in): the two views, read only. A simple view can be written
-- through, so never grant more than select on these.
grant select on public.public_businesses, public.public_products
  to anon, authenticated, service_role;

-- authenticated (logged in): RLS above limits these to the user's own rows.
grant select on public.profiles to authenticated; -- role changes: service_role only

grant select, insert, update, delete on
  public.customers, public.products, public.orders, public.assets, public.jobs,
  public.due_items, public.payments
to authenticated;

-- Column protection for businesses: plan and plan_expires_at are left out of the
-- insert and update lists, so Postgres refuses any owner request that names them.
-- A new business therefore always starts on 'free'. A trigger is not needed.
grant select on public.businesses to authenticated;
grant insert (owner_id, name, slug, type, whatsapp_number, upi_id, city, is_open)
  on public.businesses to authenticated;
grant update (name, slug, type, whatsapp_number, upi_id, city, is_open)
  on public.businesses to authenticated;

grant select, insert on public.plan_payments to authenticated;
grant update (status) on public.plan_payments to authenticated; -- admin only, by RLS

-- service_role (the Worker): bypasses RLS but still needs grants.
grant select, insert, update, delete on
  public.profiles, public.businesses, public.customers, public.products, public.orders,
  public.assets, public.jobs, public.due_items, public.payments, public.plan_payments
to service_role;
grant select, insert on public.audit_log to service_role; -- append only

revoke execute on function
  public.current_business_ids(),
  public.is_admin(),
  public.admin_set_business_plan(uuid, text, timestamptz),
  public.handle_new_user(),
  public.stamp_order_created_at(),
  public.enforce_plan_limit(),
  public.audit_change()
from public, anon, authenticated;

grant execute on function
  public.current_business_ids(),
  public.is_admin(),
  public.admin_set_business_plan(uuid, text, timestamptz)
to authenticated;

commit;
