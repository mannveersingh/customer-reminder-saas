-- 0010_staff_links: staff with roles, a log of what they do, and changing the shop's link.
-- Run after 0009 in the Supabase SQL editor, BEFORE deploying the app version that needs it.
-- The app version before it keeps working after this file has run. Running it twice is safe.
--
-- Who may do what (checked here, in the database; the app only hides buttons):
--   owner   : everything
--   manager : products, prices, orders, customers, machines, jobs, reminders, payments received
--   staff   : see orders, confirm and deliver them, product stock; prices only if the owner
--             switched that on
--   only the owner: UPI ID and online payments, plan and billing, staff, the shop's link, the
--   shop's settings. Those rules use current_business_ids(), which stays "shops I own".

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Staff
-- ---------------------------------------------------------------------------

create table if not exists public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('manager', 'staff')),
  email       text not null check (char_length(email) <= 254), -- the login that accepted, for the owner's list
  created_at  timestamptz not null default clock_timestamp(),
  primary key (business_id, user_id)
);
create index if not exists business_members_user on public.business_members (user_id);

create table if not exists public.staff_invites (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  email       text not null check (char_length(email) <= 254 and email = lower(email) and email ~ '^[^\s@]+@[^\s@]+$'),
  role        text not null check (role in ('manager', 'staff')),
  token_hash  text not null unique, -- sha-256: the link itself is never stored
  expires_at  timestamptz not null default now() + interval '7 days',
  created_at  timestamptz not null default now(),
  unique (business_id, email)
);

alter table public.businesses add column if not exists staff_can_edit_price boolean not null default false;
grant update (staff_can_edit_price) on public.businesses to authenticated; -- the owner only, by RLS

-- Free 0, Lite 2, Pro 5. An expired plan has the free limit. Keep in step with STAFF_LIMITS
-- in apps/web/src/lib/limits.ts.
create or replace function private.staff_limit(p_plan text, p_expires_at timestamptz)
returns integer
language sql stable set search_path = ''
as $$
  select case when p_expires_at < now() then 0
              when p_plan = 'pro' then 5
              when p_plan = 'lite' then 2
              else 0 end
$$;

-- A user's role in a shop: owner, manager, staff, or null. Staff over the plan's limit (the
-- plan ended or got smaller) have no access until there is room again, first come first served.
create or replace function private.member_role(p_business_id uuid, p_user uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when b.owner_id = p_user then 'owner'
    else (select m.role from public.business_members m
           where m.business_id = b.id and m.user_id = p_user
             and (select count(*) from public.business_members e
                   where e.business_id = b.id and (e.created_at, e.user_id) <= (m.created_at, m.user_id))
                 <= private.staff_limit(b.plan, b.plan_expires_at))
  end
  from public.businesses b where b.id = p_business_id
$$;

-- The shops where the logged-in user has at least this role. For the policies below.
create or replace function public.member_business_ids(p_role text)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.businesses where owner_id = auth.uid()
  union all
  select m.business_id from public.business_members m
   where m.user_id = auth.uid()
     and private.member_role(m.business_id, m.user_id) = any (case when p_role = 'staff' then array['manager', 'staff'] else array['manager'] end)
$$;

-- For the app: every shop of this login, its own first. active = false: the shop's plan has no
-- room for this member right now.
create or replace function public.my_businesses()
returns table (business_id uuid, name text, role text, active boolean)
language sql stable security definer set search_path = ''
as $$
  select x.id, x.name, x.role, x.active from (
    select b.id, b.name, 'owner' as role, true as active, 0 as place, b.created_at
      from public.businesses b where b.owner_id = auth.uid()
    union all
    select b.id, b.name, m.role, private.member_role(b.id, m.user_id) is not null, 1, m.created_at
      from public.business_members m join public.businesses b on b.id = m.business_id
     where m.user_id = auth.uid()) x
  order by x.place, x.created_at
$$;

alter table public.business_members enable row level security;
alter table public.staff_invites    enable row level security;
revoke all on public.business_members, public.staff_invites from anon, authenticated, service_role;
-- Joining only through accept_staff_invite(). Nobody can add a member or read a token hash.
grant select, delete, update (role) on public.business_members to authenticated;
grant select (id, business_id, email, role, expires_at, created_at), delete on public.staff_invites to authenticated;

drop policy if exists business_members_select on public.business_members;
create policy business_members_select on public.business_members
  for select to authenticated
  using (business_id in (select public.current_business_ids()) or user_id = (select auth.uid()));
drop policy if exists business_members_update on public.business_members;
create policy business_members_update on public.business_members
  for update to authenticated
  using (business_id in (select public.current_business_ids()))
  with check (business_id in (select public.current_business_ids()));
-- The owner removes staff; a member may also leave. Access ends with the row.
drop policy if exists business_members_delete on public.business_members;
create policy business_members_delete on public.business_members
  for delete to authenticated
  using (business_id in (select public.current_business_ids()) or user_id = (select auth.uid()));

drop policy if exists staff_invites_select on public.staff_invites;
create policy staff_invites_select on public.staff_invites
  for select to authenticated
  using (business_id in (select public.current_business_ids()));
drop policy if exists staff_invites_delete on public.staff_invites;
create policy staff_invites_delete on public.staff_invites
  for delete to authenticated
  using (business_id in (select public.current_business_ids()));

-- ---------------------------------------------------------------------------
-- 2. The log. The owner reads it with business_activity(); nobody can change it.
-- ---------------------------------------------------------------------------

alter table public.audit_log add column if not exists business_id uuid;
create index if not exists audit_log_business on public.audit_log (business_id, created_at desc);
create index if not exists audit_log_entity on public.audit_log (entity_id);

create or replace function private.log_activity(p_business_id uuid, p_action text, p_entity text, p_entity_id uuid, p_details jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.audit_log (actor_id, business_id, action, entity, entity_id, details)
  values (auth.uid(), p_business_id, p_action, p_entity, p_entity_id, jsonb_strip_nulls(p_details))
$$;

-- Daily work is logged only for shops that have staff: a shop with one person needs no log of
-- who did what. Customers' own actions (auth.uid() is null) are never logged here.
create or replace function private.logs_work(p_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
     and exists (select 1 from public.business_members where business_id = p_business_id)
$$;

create or replace function public.log_work()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_business uuid := case when tg_op = 'DELETE' then old.business_id else new.business_id end;
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  v_id uuid := (r ->> 'id')::uuid;
  v_code text := upper(left(r ->> 'id', 6));
begin
  if not private.logs_work(v_business) then
    return null;
  end if;

  if tg_table_name = 'products' then
    if tg_op <> 'UPDATE' then
      perform private.log_activity(v_business, case tg_op when 'INSERT' then 'product_added' else 'product_deleted' end,
        'products', v_id, jsonb_build_object('name', r ->> 'name', 'new', r -> 'price_paise'));
      return null;
    end if;
    if n -> 'price_paise' <> o -> 'price_paise' then
      perform private.log_activity(v_business, 'price_changed', 'products', v_id,
        jsonb_build_object('name', n ->> 'name', 'old', o -> 'price_paise', 'new', n -> 'price_paise'));
    end if;
    if n -> 'is_available' <> o -> 'is_available' then
      perform private.log_activity(v_business, 'stock_changed', 'products', v_id,
        jsonb_build_object('name', n ->> 'name', 'new', n -> 'is_available'));
    end if;
    if n - array['price_paise', 'is_available'] <> o - array['price_paise', 'is_available'] then
      perform private.log_activity(v_business, 'product_changed', 'products', v_id, jsonb_build_object('name', n ->> 'name'));
    end if;

  elsif tg_table_name = 'orders' then
    if n -> 'status' <> o -> 'status' then
      perform private.log_activity(v_business, 'order_status', 'orders', v_id,
        jsonb_build_object('code', v_code, 'old', o -> 'status', 'new', n -> 'status'));
    end if;
    if n -> 'payment_claim' <> o -> 'payment_claim' then
      perform private.log_activity(v_business, 'payment_checked', 'orders', v_id,
        jsonb_build_object('code', v_code, 'new', n -> 'payment_claim', 'amount', n -> 'total_paise'));
    elsif n -> 'payment_status' <> o -> 'payment_status' and pg_trigger_depth() = 1 then
      -- depth 1: set by hand, not by the trigger that follows recorded payments
      perform private.log_activity(v_business, 'order_payment_status', 'orders', v_id,
        jsonb_build_object('code', v_code, 'old', o -> 'payment_status', 'new', n -> 'payment_status'));
    end if;

  elsif tg_table_name = 'payments' then
    perform private.log_activity(v_business, 'payment_' || case tg_op when 'INSERT' then 'added' when 'UPDATE' then 'changed' else 'deleted' end,
      'payments', v_id, jsonb_build_object('amount', r -> 'amount_paise', 'method', r -> 'method'));

  elsif tg_table_name = 'due_items' then
    if pg_trigger_depth() = 1 then -- not the ones that a machine or a job makes by itself
      perform private.log_activity(v_business, 'reminder_' || case tg_op when 'INSERT' then 'added' when 'DELETE' then 'deleted' else r ->> 'status' end,
        'due_items', v_id, jsonb_build_object('name', r ->> 'title'));
    end if;

  else -- customers (changed, deleted), assets, jobs
    if pg_trigger_depth() = 1 then
      perform private.log_activity(v_business,
        case tg_table_name when 'customers' then 'customer' when 'assets' then 'machine' else 'job' end || '_'
          || case tg_op when 'INSERT' then 'added' when 'DELETE' then 'deleted'
                        else case when tg_table_name = 'jobs' and n -> 'status' <> o -> 'status' then n ->> 'status' else 'changed' end end,
        tg_table_name, v_id, jsonb_build_object('name', coalesce(r ->> 'name', r ->> 'title', r ->> 'type')));
    end if;
  end if;
  return null;
end;
$$;

-- One line for a whole CSV import, not one per customer.
create or replace function public.log_customers_added()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
begin
  for r in select business_id, count(*) as n, min(name) as name, min(id::text)::uuid as id from added group by business_id loop
    if private.logs_work(r.business_id) then
      perform private.log_activity(r.business_id, 'customer_added', 'customers', case when r.n = 1 then r.id end,
        jsonb_build_object('name', case when r.n = 1 then r.name end, 'count', r.n));
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists products_log on public.products;
create trigger products_log after insert or update or delete on public.products
  for each row execute function public.log_work();
drop trigger if exists orders_log on public.orders;
create trigger orders_log after update on public.orders
  for each row execute function public.log_work();
drop trigger if exists payments_log on public.payments;
create trigger payments_log after insert or update or delete on public.payments
  for each row execute function public.log_work();
drop trigger if exists due_items_log on public.due_items;
create trigger due_items_log after insert or update or delete on public.due_items
  for each row execute function public.log_work();
drop trigger if exists assets_log on public.assets;
create trigger assets_log after insert or update or delete on public.assets
  for each row execute function public.log_work();
drop trigger if exists jobs_log on public.jobs;
create trigger jobs_log after insert or update or delete on public.jobs
  for each row execute function public.log_work();
drop trigger if exists customers_log on public.customers;
create trigger customers_log after update or delete on public.customers
  for each row execute function public.log_work();
drop trigger if exists customers_log_added on public.customers;
create trigger customers_log_added after insert on public.customers
  referencing new table as added
  for each statement execute function public.log_customers_added();

-- Always logged, for every shop: the link, the UPI ID and staff.
create or replace function public.log_owner_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'businesses' then
    if new.slug <> old.slug then
      perform private.log_activity(new.id, 'link_changed', 'businesses', new.id, jsonb_build_object('old', old.slug, 'new', new.slug));
    end if;
    if new.upi_id is distinct from old.upi_id then
      perform private.log_activity(new.id, 'upi_changed', 'businesses', new.id, jsonb_build_object('old', old.upi_id, 'new', new.upi_id));
    end if;
    if new.staff_can_edit_price <> old.staff_can_edit_price then
      perform private.log_activity(new.id, 'staff_price_setting', 'businesses', new.id, jsonb_build_object('new', new.staff_can_edit_price));
    end if;
  elsif tg_op = 'INSERT' then
    perform private.log_activity(new.business_id, 'staff_joined', 'business_members', new.user_id, jsonb_build_object('name', new.email, 'new', new.role));
  elsif tg_op = 'UPDATE' then
    if new.role <> old.role then
      perform private.log_activity(new.business_id, 'staff_role', 'business_members', new.user_id,
        jsonb_build_object('name', new.email, 'old', old.role, 'new', new.role));
    end if;
  else
    perform private.log_activity(old.business_id, case when auth.uid() = old.user_id then 'staff_left' else 'staff_removed' end,
      'business_members', old.user_id, jsonb_build_object('name', old.email));
  end if;
  return null;
end;
$$;

drop trigger if exists businesses_log on public.businesses;
create trigger businesses_log after update on public.businesses
  for each row execute function public.log_owner_change();
drop trigger if exists business_members_log on public.business_members;
create trigger business_members_log after insert or update or delete on public.business_members
  for each row execute function public.log_owner_change();

-- What the owner sees: newest first, 50 at a time (p_before = created_at of the last one).
-- who: owner, the person's email, or null (LinkifyKart support or the system).
create or replace function public.business_activity(p_business_id uuid, p_before timestamptz default null)
returns table (id uuid, at timestamptz, who text, action text, entity text, entity_id uuid, details jsonb)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.created_at,
         case when a.actor_id = b.owner_id then 'owner' else u.email::text end,
         a.action, a.entity, a.entity_id,
         case when a.action = 'business_plan_changed' -- older rows hold the whole business
              then jsonb_build_object('old', a.details #> '{old,plan}', 'new', a.details #> '{new,plan}')
              else a.details end
    from public.audit_log a
    -- Payment gateway and plan changes (0001, 0009) name the business as the entity.
    join public.businesses b on b.id = coalesce(a.business_id, a.entity_id)
    left join auth.users u on u.id = a.actor_id and u.id <> b.owner_id
                          and not exists (select 1 from public.profiles p where p.id = u.id and p.role = 'admin')
   where (a.business_id = p_business_id or (a.business_id is null and a.entity = 'businesses' and a.entity_id = p_business_id))
     and b.owner_id = auth.uid()
     and (p_before is null or a.created_at < p_before)
   order by a.created_at desc
   limit 50
$$;

-- ---------------------------------------------------------------------------
-- 3. Inviting and joining
-- ---------------------------------------------------------------------------

-- Only the Worker calls this, for the logged-in user p_user, and then sends the email. The
-- token is returned once and never stored. Inviting the same email again makes a new link.
create or replace function public.create_staff_invite(p_user uuid, p_business_id uuid, p_email text, p_role text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_biz   public.businesses%rowtype;
  v_email text := lower(trim(p_email));
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_limit integer;
  v_id    uuid;
begin
  -- The lock makes two invites at the same moment count in turn.
  select * into v_biz from public.businesses where id = p_business_id and owner_id = p_user for no key update;
  if not found then
    raise exception 'not_owner';
  end if;
  if exists (select 1 from auth.users where id = p_user and lower(email) = v_email) then
    raise exception 'own_email';
  end if;
  if exists (select 1 from public.business_members where business_id = v_biz.id and lower(email) = v_email) then
    raise exception 'already_member';
  end if;
  v_limit := private.staff_limit(v_biz.plan, v_biz.plan_expires_at);
  if (select count(*) from public.business_members where business_id = v_biz.id)
     + (select count(*) from public.staff_invites where business_id = v_biz.id and email <> v_email and expires_at > now())
     >= v_limit then
    raise exception 'staff_limit' using detail = v_limit::text;
  end if;
  if (select count(*) from public.audit_log
       where business_id = v_biz.id and action = 'staff_invited' and created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_invites';
  end if;

  delete from public.staff_invites where business_id = v_biz.id and (email = v_email or expires_at <= now());
  insert into public.staff_invites (business_id, email, role, token_hash)
  values (v_biz.id, v_email, p_role, encode(sha256(v_token::bytea), 'hex'))
  returning id into v_id;
  insert into public.audit_log (actor_id, business_id, action, entity, entity_id, details)
  values (p_user, v_biz.id, 'staff_invited', 'staff_invites', v_id, jsonb_build_object('name', v_email, 'new', p_role));
  return jsonb_build_object('token', v_token, 'business_name', v_biz.name);
end;
$$;

-- What the invite page shows before login. Only for someone who has the link.
create or replace function public.staff_invite_info(p_token text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'business_name', b.name, 'role', i.role, 'expired', i.expires_at <= now(),
           'email_hint', left(i.email, 1) || '***@' || split_part(i.email, '@', 2))
    from public.staff_invites i join public.businesses b on b.id = i.business_id
   where i.token_hash = encode(sha256(p_token::bytea), 'hex')
$$;

-- The invited person, logged in with the invited email (confirmed), joins the shop.
create or replace function public.accept_staff_invite(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_invite public.staff_invites%rowtype;
  v_biz    public.businesses%rowtype;
  v_email  text;
begin
  select * into v_invite from public.staff_invites where token_hash = encode(sha256(p_token::bytea), 'hex');
  if not found then
    raise exception 'Ye invite link ab kaam nahi karta. Owner se naya link maango.';
  end if;
  -- Always the shop first, then the invite, like create_staff_invite(): no deadlock.
  select * into v_biz from public.businesses where id = v_invite.business_id for no key update;
  select * into v_invite from public.staff_invites where id = v_invite.id for update;
  if not found or v_invite.expires_at <= now() then
    raise exception 'Ye invite link ab kaam nahi karta. Owner se naya link maango.';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is distinct from v_invite.email then
    raise exception 'Ye invite kisi aur email ke liye hai. Usi email se login karo jis par invite aaya.';
  end if;
  if v_biz.owner_id = auth.uid() then
    raise exception 'Ye aapki apni dukaan hai.';
  end if;
  if (select count(*) from public.business_members where business_id = v_biz.id)
     >= private.staff_limit(v_biz.plan, v_biz.plan_expires_at) then
    raise exception 'Is dukaan ke plan mein aur staff ki jagah nahi hai. Owner se baat karo.';
  end if;
  insert into public.business_members (business_id, user_id, role, email)
  values (v_biz.id, auth.uid(), v_invite.role, v_email)
  on conflict (business_id, user_id) do update set role = excluded.role;
  delete from public.staff_invites where id = v_invite.id;
  return v_biz.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Access rules by role
-- ---------------------------------------------------------------------------

drop policy if exists businesses_select on public.businesses;
create policy businesses_select on public.businesses
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin())
         or id in (select public.member_business_ids('staff')));
-- businesses_insert and businesses_update (0001, 0007) stay: only the owner.

do $$
declare
  t text;
begin
  foreach t in array array['customers', 'assets', 'jobs', 'due_items', 'payments'] loop
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_manager', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (business_id in (select public.member_business_ids(''manager'')))
         with check (business_id in (select public.member_business_ids(''manager'')))', t || '_manager', t);
  end loop;
end $$;

drop policy if exists products_owner on public.products;
drop policy if exists products_select on public.products;
drop policy if exists products_insert on public.products;
drop policy if exists products_update on public.products;
drop policy if exists products_delete on public.products;
create policy products_select on public.products for select to authenticated
  using (business_id in (select public.member_business_ids('staff')));
create policy products_insert on public.products for insert to authenticated
  with check (business_id in (select public.member_business_ids('manager')));
create policy products_update on public.products for update to authenticated
  using (business_id in (select public.member_business_ids('staff')))
  with check (business_id in (select public.member_business_ids('staff')));
create policy products_delete on public.products for delete to authenticated
  using (business_id in (select public.member_business_ids('manager')));

drop policy if exists orders_owner on public.orders;
drop policy if exists orders_select on public.orders;
drop policy if exists orders_update on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (business_id in (select public.member_business_ids('staff')));
create policy orders_update on public.orders for update to authenticated
  using (business_id in (select public.member_business_ids('staff')))
  with check (business_id in (select public.member_business_ids('staff')));

-- RLS decides which rows; these two decide which columns the "staff" role may change.
create or replace function public.guard_product_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_free text[] := array['is_available', 'few_left']; -- few_left comes with 0011
begin
  if auth.uid() is null or private.member_role(old.business_id, auth.uid()) is distinct from 'staff' then
    return new;
  end if;
  if (select staff_can_edit_price from public.businesses where id = old.business_id) then
    v_free := v_free || array['price_paise', 'mrp_paise'];
  end if;
  if to_jsonb(new) - v_free <> to_jsonb(old) - v_free then
    raise exception 'Aap sirf stock badal sakte ho. Baaki ke liye owner se baat karo.';
  end if;
  return new;
end;
$$;
drop trigger if exists products_guard_staff on public.products;
create trigger products_guard_staff before update on public.products
  for each row execute function public.guard_product_update();

create or replace function public.guard_order_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or private.member_role(old.business_id, auth.uid()) is distinct from 'staff' then
    return new;
  end if;
  if new.payment_status <> old.payment_status then
    raise exception 'Payment sirf owner ya manager badal sakte hain.';
  end if;
  if new.status <> old.status and (old.status = 'cancelled' or new.status = 'cancelled') then
    raise exception 'Order cancel sirf owner ya manager kar sakte hain.';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_guard_staff on public.orders;
create trigger orders_guard_staff before update on public.orders
  for each row execute function public.guard_order_update();

-- Verify / Reject a UPI payment: owner and manager (0008, now by role).
create or replace function public.review_order_payment(p_order_id uuid, p_verify boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_due   bigint;
begin
  select * into v_order from public.orders
   where id = p_order_id and business_id in (select public.member_business_ids('manager'))
     for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  if v_order.payment_claim <> 'payment_claimed' then
    raise exception 'This payment was already checked. Please reload the page.';
  end if;

  if not coalesce(p_verify, false) then
    update public.orders set payment_claim = 'rejected' where id = p_order_id;
    return;
  end if;

  v_due := public.order_due_paise(v_order);
  update public.orders
     set payment_claim = 'verified', payment_verified_at = now(), payment_verified_by = auth.uid()
   where id = p_order_id;
  if v_due > 0 and v_order.customer_id is not null then
    -- payments_sync_order_status (0004) then sets payment_status to paid.
    insert into public.payments (business_id, customer_id, order_id, amount_paise, method, note)
    values (v_order.business_id, v_order.customer_id, v_order.id, v_due, 'upi',
            'Order #' || upper(left(v_order.id::text, 6)) || ' · UTR ' || v_order.payment_utr);
  elsif v_due > 0 then
    -- Not in the customer list (plan limit): only the order is marked, as with "Mark paid".
    update public.orders set payment_status = 'paid' where id = p_order_id;
  end if;
end;
$$;

-- Order emails also go out when staff change an order. p_owner: any member of the shop.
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
     and (p_owner is null or private.member_role(b.id, p_owner) is not null)
$$;

-- Product photos: owner and manager. The shop's own photos (logo, cover, owner) are in the same
-- folder; a manager can't delete those.
create or replace function private.is_profile_photo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.businesses b,
         jsonb_each_text(to_jsonb(b)) f
     where b.id::text = split_part(p_name, '/', 1)
       and f.key in ('logo_path', 'cover_path', 'owner_photo_path')
       and f.value = replace(p_name, '-thumb.', '.'))
$$;

drop policy if exists product_images_owner_read on storage.objects;
create policy product_images_owner_read on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images'
         and (storage.foldername(name))[1] in (select b::text from public.member_business_ids('manager') b));
drop policy if exists product_images_owner_insert on storage.objects;
create policy product_images_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images'
              and (storage.foldername(name))[1] in (select b::text from public.member_business_ids('manager') b)
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(-thumb)?\.(webp|jpg)$'
              and private.storage_has_room(bucket_id, (storage.foldername(name))[1]));
drop policy if exists product_images_owner_delete on storage.objects;
create policy product_images_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images'
         and ((storage.foldername(name))[1] in (select b::text from public.current_business_ids() b)
              or ((storage.foldername(name))[1] in (select b::text from public.member_business_ids('manager') b)
                  and not private.is_profile_photo(name))));

-- ---------------------------------------------------------------------------
-- 5. The shop's link (slug)
--    - New links: 3 to 30 small letters, numbers and single hyphens; no reserved, abusive or
--      brand words. Older, longer links stay valid: businesses_slug_check is unchanged.
--    - One change in 30 days. Support can allow one more with admin_allow_link_change().
--    - The old link stays reserved for the same shop (0007) and now also opens it.
-- ---------------------------------------------------------------------------

-- null = fine. Keep the reserved words in step with RESERVED_SLUGS in
-- apps/web/src/lib/validation.ts (a test compares them).
create or replace function public.slug_problem(p_slug text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when coalesce(p_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then 'format'
    when char_length(p_slug) not between 3 and 30 then 'length'
    when p_slug = any (array[
      'admin', 'api', 'app', 'assets', 'auth', 'dashboard', 'health', 'help', 'home', 'login',
      'logout', 'public', 'settings', 'shop', 'signup', 'static', 'support', 'www',
      'upi', 'paytm', 'phonepe', 'gpay', 'googlepay', 'bhim', 'npci', 'kyc', 'official', 'verify',
      'refund', 'customer-care', 'helpline', 'payment', 'payments',
      'pricing', 'plans', 'plan', 'billing', 'privacy', 'terms', 'faq', 'about', 'contact', 'join',
      'invite', 'staff', 'owner', 'manager', 'onboarding', 'webhooks', 'webhook', 'sitemap', 'robots',
      'account', 'security', 'test', 'demo', 'blog', 'team', 'bill', 'order', 'orders']) then 'reserved'
    -- Our name, and names used in payment and support scams. Hyphens don't hide them.
    when replace(p_slug, '-', '') ~ '(linkifykart|linkifycart|paytm|phonepe|googlepay|razorpay|cashfree|whatsapp|instagram|facebook|flipkart|amazonpay|aadhaar|aadhar|customercare|kycupdate|refundhelp)'
      or string_to_array(p_slug, '-') && array['amazon', 'google', 'gpay', 'bhim', 'npci', 'rbi', 'uidai', 'sbi', 'kyc', 'helpline', 'official', 'verify']
      then 'blocked'
    when replace(p_slug, '-', '') ~ '(madarchod|maderchod|behenchod|bhenchod|bahenchod|chutiya|chutiye|bhosdi|bhosadi|gaandu|fuck|bitch|asshole|xxx)'
      or string_to_array(p_slug, '-') && array['gandu', 'gand', 'gaand', 'chut', 'randi', 'lund', 'lauda', 'lavda', 'loda', 'jhant', 'harami', 'kutiya', 'bsdk', 'sex', 'sexy', 'porn', 'shit', 'nude', 'escort']
      then 'blocked'
  end
$$;

-- For the live check: ok, yours (the current link), taken, or one of slug_problem().
create or replace function public.slug_check(p_slug text)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.businesses where slug = p_slug and owner_id = auth.uid()) then 'yours'
    when public.slug_problem(p_slug) is not null then public.slug_problem(p_slug)
    when exists (select 1 from public.businesses where slug = p_slug)
      or exists (select 1 from public.retired_slugs r join public.businesses b on b.id = r.business_id
                  where r.slug = p_slug and b.owner_id is distinct from auth.uid()) then 'taken'
    else 'ok' end
$$;

-- The app version before this file asks this one.
create or replace function public.slug_available(p_slug text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.slug_check(p_slug) = 'ok'
$$;

-- The unique index on businesses.slug has the last word. The locks also close the gap where one
-- shop leaves a link at the very moment that another takes it: the second waits, and then sees
-- that the link is reserved.
create or replace function public.reserve_old_slug()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_problem text;
begin
  if tg_op = 'UPDATE' and new.slug is not distinct from old.slug then
    return new;
  end if;
  v_problem := public.slug_problem(new.slug);
  -- The demo data and support (SQL editor, no login) may use any link the table allows.
  if v_problem is not null and auth.uid() is not null then
    raise exception '%', case v_problem
      when 'length' then 'Link 3 se 30 akshar ka rakho.'
      when 'format' then 'Link mein sirf chhote English akshar, number aur hyphen (-) likho.'
      else 'Ye link nahi le sakte. Koi aur likho.' end;
  end if;
  if tg_op = 'UPDATE' then
    perform pg_advisory_xact_lock(hashtext('slug:' || least(old.slug, new.slug)));
    perform pg_advisory_xact_lock(hashtext('slug:' || greatest(old.slug, new.slug)));
  else
    perform pg_advisory_xact_lock(hashtext('slug:' || new.slug));
  end if;
  if exists (select 1 from public.retired_slugs r where r.slug = new.slug and r.business_id <> new.id) then
    raise exception 'This link is already taken.' using errcode = 'unique_violation';
  end if;
  if tg_op = 'UPDATE' then
    insert into public.retired_slugs (slug, business_id) values (old.slug, old.id)
    on conflict (slug) do update set retired_at = now();
  end if;
  return new;
end;
$$;

create or replace function public.limit_slug_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.slug is distinct from old.slug then
    if old.slug_changed_at > now() - interval '30 days' then
      raise exception 'Link mahine mein ek hi baar badal sakte ho. % ke baad phir badal sakte ho.',
        to_char(old.slug_changed_at at time zone 'Asia/Kolkata' + interval '30 days', 'DD Mon YYYY');
    end if;
    new.slug_changed_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.admin_allow_link_change(p_business_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = 'insufficient_privilege';
  end if;
  update public.businesses set slug_changed_at = null where id = p_business_id;
  if not found then
    raise exception 'Business not found';
  end if;
  perform private.log_activity(p_business_id, 'link_change_allowed', 'businesses', p_business_id, '{}');
end;
$$;

-- The link that a shop has now, for any link it ever had. Unknown links come back unchanged.
create or replace function public.current_slug(p_slug text)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select slug from public.businesses where slug = p_slug),
    (select b.slug from public.retired_slugs r join public.businesses b on b.id = r.business_id where r.slug = p_slug),
    p_slug)
$$;

-- As in 0008, and orders from a page that was opened with the shop's old link also arrive.
create or replace function public.create_public_order(
  p_slug       text,
  p_request_id uuid,
  p_items      jsonb,
  p_name       text,
  p_phone      text,
  p_address    text,
  p_email      text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_order jsonb := public.create_public_order(public.current_slug(p_slug), p_request_id, p_items, p_name, p_phone, p_address);
begin
  -- created_at = now() only for an order made in this transaction, so a repeated request
  -- can't put another email on an older order.
  update public.orders
     set customer_email = p_email
   where id = (v_order ->> 'order_id')::uuid
     and created_at = now()
     and p_email is not null;
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Who may call what
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.staff_limit(text, timestamptz), private.member_role(uuid, uuid),
  private.log_activity(uuid, text, text, uuid, jsonb), private.logs_work(uuid) from authenticated;
grant execute on function private.storage_has_room(text, text), private.is_profile_photo(text) to authenticated;

revoke execute on function
  public.member_business_ids(text), public.my_businesses(), public.business_activity(uuid, timestamptz),
  public.create_staff_invite(uuid, uuid, text, text), public.staff_invite_info(text), public.accept_staff_invite(text),
  public.slug_problem(text), public.slug_check(text), public.current_slug(text), public.admin_allow_link_change(uuid),
  public.log_work(), public.log_customers_added(), public.log_owner_change(),
  public.guard_product_update(), public.guard_order_update()
from public, anon, authenticated;

grant execute on function
  public.member_business_ids(text), public.my_businesses(), public.business_activity(uuid, timestamptz),
  public.accept_staff_invite(text), public.slug_check(text), public.admin_allow_link_change(uuid)
to authenticated;
grant execute on function public.staff_invite_info(text) to anon, authenticated;
grant execute on function public.create_staff_invite(uuid, uuid, text, text), public.current_slug(text) to service_role;

commit;
