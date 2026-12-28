-- 0007_security_fixes: fixes from the security audit (docs/SECURITY-AUDIT.md).
-- Run after 0006, once, in the Supabase SQL editor. It stops with a clear message,
-- and changes nothing, if existing data needs a manual fix first.

begin;

-- ---------------------------------------------------------------------------
-- Existing data that the new rules would refuse
-- ---------------------------------------------------------------------------

do $$
declare
  v_slugs text;
begin
  if exists (select 1 from public.businesses group by owner_id having count(*) > 1) then
    raise exception 'An account owns more than one business. Keep one business per account, then run this file again.';
  end if;
  select string_agg(slug, ', ') into v_slugs from public.businesses
   where slug in ('upi', 'paytm', 'phonepe', 'gpay', 'googlepay', 'bhim', 'npci', 'kyc', 'official',
                  'verify', 'refund', 'customer-care', 'helpline', 'payment', 'payments');
  if v_slugs is not null then
    raise exception 'These links are now reserved: %. Change them, then run this file again.', v_slugs;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. One business per account. The app only ever shows an owner's first business;
--    more of them only multiplied the free limits and let one account squat links.
--    Supabase anonymous sign-ins (off by default) never own a business. (H-01)
-- ---------------------------------------------------------------------------

create unique index businesses_one_per_owner on public.businesses (owner_id);
drop index if exists public.businesses_owner_id_idx; -- the unique index above does its job

alter policy businesses_insert on public.businesses
  with check (owner_id = (select auth.uid())
              and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

-- ---------------------------------------------------------------------------
-- 2. A link a business gave up stays reserved for that business, so nobody else
--    can take over its old QR posters and WhatsApp links. (M-02)
-- ---------------------------------------------------------------------------

create table public.retired_slugs (
  slug        text primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  retired_at  timestamptz not null default now()
);
alter table public.retired_slugs enable row level security; -- no policies: only the functions below read it
revoke all on public.retired_slugs from anon, authenticated, service_role;

create function public.reserve_old_slug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.retired_slugs r where r.slug = new.slug and r.business_id <> new.id) then
    raise exception 'This link is already taken.' using errcode = 'unique_violation';
  end if;
  if tg_op = 'UPDATE' and new.slug is distinct from old.slug then
    insert into public.retired_slugs (slug, business_id) values (old.slug, old.id)
    on conflict (slug) do nothing;
  end if;
  return new;
end;
$$;

-- Fires before businesses_slug_change_once (triggers run in name order). If that one
-- refuses the change, the whole statement is undone, including this insert.
create trigger businesses_reserve_old_slug
  before insert or update of slug on public.businesses
  for each row execute function public.reserve_old_slug();

-- ---------------------------------------------------------------------------
-- 3. Shop pages by exact link only. The public_businesses view let anyone download
--    every business with its WhatsApp number and UPI ID in one request. (M-01)
-- ---------------------------------------------------------------------------

-- One business and its available products (at most 500), for the public order page.
-- Null if no business has this link. Closed shops and service businesses list no products.
create function public.public_shop(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'slug', b.slug, 'type', b.type,
    'whatsapp_number', b.whatsapp_number, 'upi_id', b.upi_id, 'is_open', b.is_open,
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

-- For the link field in onboarding and settings: is this link free to take?
create function public.slug_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.businesses where slug = p_slug)
     and not exists (select 1 from public.retired_slugs where slug = p_slug)
$$;

drop view public.public_products;
drop view public.public_businesses;

-- ---------------------------------------------------------------------------
-- 4. More reserved links: payment apps and words used in payment scams.
--    Keep the list in step with RESERVED_SLUGS in apps/web/src/lib/validation.ts.
-- ---------------------------------------------------------------------------

alter table public.businesses drop constraint businesses_slug_check;
alter table public.businesses add constraint businesses_slug_check check (
  slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and char_length(slug) between 3 and 50
  and slug not in ('admin', 'api', 'app', 'assets', 'auth', 'dashboard',
                   'health', 'help', 'home', 'login', 'logout', 'public',
                   'settings', 'shop', 'signup', 'static', 'support', 'www',
                   'upi', 'paytm', 'phonepe', 'gpay', 'googlepay', 'bhim', 'npci', 'kyc', 'official',
                   'verify', 'refund', 'customer-care', 'helpline', 'payment', 'payments')
);

-- ---------------------------------------------------------------------------
-- 5. Plan limits
--   - Cancelled orders no longer count, so a shop flooded with fake orders gets its
--     slots back by cancelling them. Taking an order back out of "cancelled"
--     counts again. (M-04)
--   - On the free plan (and an expired plan), reminders, machines, jobs and payments
--     have ceilings too, far above what a 50-customer business needs, so one free
--     account can't fill the shared database. (H-01)
--   - Owners no longer add, edit or delete orders directly. Orders come only from the
--     shop page through the Worker; owners change the status and payment status.
-- ---------------------------------------------------------------------------

create or replace function public.enforce_plan_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan  text;
  v_limit integer;
  v_count integer;
begin
  if tg_table_name = 'orders' then
    if new.status = 'cancelled' then
      return null; -- doesn't count
    end if;
    if tg_op = 'UPDATE' and new.business_id = old.business_id and old.status <> 'cancelled' then
      return null; -- was already counted
    end if;
  elsif tg_op = 'UPDATE' and new.business_id = old.business_id then
    return null;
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
    when 'due_items' then case v_plan when 'free' then 10000 end
    when 'assets'    then case v_plan when 'free' then 500 end
    when 'jobs'      then case v_plan when 'free' then 2000 end
    when 'payments'  then case v_plan when 'free' then 5000 end
  end;

  if v_limit is null then
    return null; -- no limit
  end if;

  if tg_table_name = 'customers' then
    select count(*) into v_count from public.customers c where c.business_id = new.business_id;
  elsif tg_table_name = 'products' then
    select count(*) into v_count from public.products p where p.business_id = new.business_id;
  elsif tg_table_name = 'orders' then
    select count(*) into v_count from public.orders o
     where o.business_id = new.business_id
       and o.status <> 'cancelled'
       and o.created_at >= date_trunc('month', now(), 'Asia/Kolkata');
  elsif tg_table_name = 'due_items' then
    select count(*) into v_count from public.due_items d where d.business_id = new.business_id;
  elsif tg_table_name = 'assets' then
    select count(*) into v_count from public.assets a where a.business_id = new.business_id;
  elsif tg_table_name = 'jobs' then
    select count(*) into v_count from public.jobs j where j.business_id = new.business_id;
  else
    select count(*) into v_count from public.payments y where y.business_id = new.business_id;
  end if;

  if v_count > v_limit then
    raise exception 'Plan limit reached: the % plan allows % %. Upgrade your plan to add more.',
      v_plan, v_limit,
      case tg_table_name when 'orders' then 'orders per month' when 'due_items' then 'reminders'
                         when 'assets' then 'machines' else tg_table_name end;
  end if;

  return null;
end;
$$;

drop trigger orders_plan_limit on public.orders;
create trigger orders_plan_limit
  after insert or update of business_id, status on public.orders
  for each row execute function public.enforce_plan_limit();

create trigger due_items_plan_limit
  after insert or update of business_id on public.due_items
  for each row execute function public.enforce_plan_limit();

create trigger assets_plan_limit
  after insert or update of business_id on public.assets
  for each row execute function public.enforce_plan_limit();

create trigger jobs_plan_limit
  after insert or update of business_id on public.jobs
  for each row execute function public.enforce_plan_limit();

create trigger payments_plan_limit
  after insert or update of business_id on public.payments
  for each row execute function public.enforce_plan_limit();

-- Deleting orders also reset the monthly count; adding them skipped the shop page's checks.
revoke insert, update, delete on public.orders from authenticated;
grant update (status, payment_status) on public.orders to authenticated;

-- 1 to 365 days, as in the app. A huge value made every order of that product fail.
update public.products set reorder_days = 365 where reorder_days > 365;
alter table public.products add constraint products_reorder_days_max check (reorder_days <= 365);

-- ---------------------------------------------------------------------------
-- 6. Public orders: the items are checked here too, a repeated request must come
--    from the same phone, and a full reminder ceiling never stops an order.
-- ---------------------------------------------------------------------------

create or replace function public.create_public_order(
  p_slug       text,
  p_request_id uuid,
  p_items      jsonb, -- [{"product_id": "...", "qty": 2}]
  p_name       text,
  p_phone      text,
  p_address    text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_biz       public.businesses%rowtype;
  v_order     public.orders%rowtype;
  v_customer  uuid;
  v_opted_out boolean;
  v_items     jsonb;
  v_total     bigint;
  v_missing   jsonb;
  v_lines     bigint;
  v_min_qty   bigint;
  v_max_qty   bigint;
  v_today     date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into v_biz from public.businesses where slug = p_slug;
  if not found or v_biz.type = 'service' then
    raise exception 'shop_not_found';
  end if;

  -- The phone lost the reply and sent the same order again: return the first one,
  -- but only to the phone number that placed it.
  select * into v_order from public.orders where business_id = v_biz.id and request_id = p_request_id;
  if found then
    if v_order.customer_phone <> p_phone then
      raise exception 'request_reused';
    end if;
    return public.public_order_json(v_order, v_biz);
  end if;

  if not v_biz.is_open then
    raise exception 'shop_closed';
  end if;

  -- 1 to 50 lines, each a product id and a whole number of at most 3 digits.
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'bad_items';
  end if;
  if jsonb_array_length(p_items) not between 1 and 50
     or exists (select 1 from jsonb_array_elements(p_items) e
                 where jsonb_typeof(e) <> 'object'
                    or coalesce(e ->> 'product_id', '')
                       !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    or coalesce(e ->> 'qty', '') !~ '^[0-9]{1,3}$') then
    raise exception 'bad_items';
  end if;

  -- Names and prices come from the database, never from the request.
  with wanted as (
    select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::integer) as qty
      from jsonb_array_elements(p_items) e
     group by 1
  )
  select count(*),
         min(w.qty),
         max(w.qty),
         jsonb_agg(w.product_id) filter (where p.id is null or not p.is_available),
         jsonb_agg(jsonb_build_object(
             'product_id', p.id, 'name', p.name, 'unit', p.unit, 'qty', w.qty,
             'price_paise', p.price_paise, 'line_paise', p.price_paise * w.qty)
           order by p.sort_order, p.name) filter (where p.is_available),
         sum(p.price_paise::bigint * w.qty) filter (where p.is_available)
    into v_lines, v_min_qty, v_max_qty, v_missing, v_items, v_total
    from wanted w
    left join public.products p on p.id = w.product_id and p.business_id = v_biz.id;

  if v_lines < 1 or v_lines > 50 or v_min_qty < 1 or v_max_qty > 99 then
    raise exception 'bad_items';
  end if;
  if v_missing is not null then
    raise exception 'products_unavailable' using detail = v_missing::text;
  end if;
  if v_total > 2147483647 then
    raise exception 'total_too_large';
  end if;

  -- A lasting limit per phone number, on top of the Worker's own limits.
  if (select count(*) from public.orders
       where business_id = v_biz.id
         and customer_phone = p_phone
         and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too_many_orders';
  end if;

  -- Find the customer by phone, or add them. A saved customer's details are never changed here.
  select id, opt_out_reminders into v_customer, v_opted_out
    from public.customers where business_id = v_biz.id and phone = p_phone;
  if v_customer is null then
    begin
      insert into public.customers (business_id, name, phone, address)
      values (v_biz.id, p_name, p_phone, nullif(p_address, ''))
      on conflict (business_id, phone) do nothing
      returning id, opt_out_reminders into v_customer, v_opted_out;
      if v_customer is null then -- added by another order a moment ago
        select id, opt_out_reminders into v_customer, v_opted_out
          from public.customers where business_id = v_biz.id and phone = p_phone;
      end if;
    exception when raise_exception then
      -- The plan's customer limit is full: still take the order, just don't save the customer.
      v_customer := null;
    end;
  end if;

  begin
    insert into public.orders
      (business_id, customer_id, customer_name, customer_phone, customer_address, items, total_paise, request_id)
    values
      (v_biz.id, v_customer, p_name, p_phone, nullif(p_address, ''), v_items, v_total, p_request_id)
    returning * into v_order;
  exception
    when raise_exception then -- the free plan's monthly order limit
      raise exception 'order_limit_reached';
    when unique_violation then -- the same request arrived twice at the same moment
      select * into v_order from public.orders where business_id = v_biz.id and request_id = p_request_id;
      if v_order.customer_phone <> p_phone then
        raise exception 'request_reused';
      end if;
      return public.public_order_json(v_order, v_biz);
  end;

  -- Reorder reminders for products that have reorder_days. Buying the same product
  -- again moves the open reminder instead of adding another one. source_id = product.
  if v_customer is not null and not coalesce(v_opted_out, false) then
    begin
      with reorder as (
        select p.id, p.name, v_today + p.reorder_days as due
          from jsonb_array_elements(v_items) i
          join public.products p on p.id = (i ->> 'product_id')::uuid
         where p.reorder_days is not null
      ),
      moved as (
        update public.due_items d
           set due_date = r.due, status = 'pending', title = r.name
          from reorder r
         where d.business_id = v_biz.id
           and d.customer_id = v_customer
           and d.kind = 'reorder'
           and d.source_id = r.id
           and d.status in ('pending', 'sent', 'snoozed')
        returning d.source_id
      )
      insert into public.due_items (business_id, customer_id, kind, title, due_date, source_id)
      select v_biz.id, v_customer, 'reorder', r.name, r.due, r.id
        from reorder r
       where r.id not in (select source_id from moved);
    exception when raise_exception then
      null; -- the free plan's reminder ceiling is full: the order still goes through
    end;
  end if;

  return public.public_order_json(v_order, v_biz);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Plan payments: a new payment's UTR is the 12-digit UPI reference number, so the
--    same bank payment can't be sent again written another way ("UTR4123...",
--    a trailing space). Payments sent before this file keep what they had. (M-03)
-- ---------------------------------------------------------------------------

alter table public.plan_payments add constraint plan_payments_reference_format check (
  status <> 'pending' or (reference is not null and reference ~ '^[0-9]{12}$')
) not valid;

-- ---------------------------------------------------------------------------
-- 8. Storage (M-05):
--   - Files up to 512 KB. The app uploads photos of about 150 KB and screenshots of
--     about 300 KB; the phone still accepts originals up to 5 MB and shrinks them.
--   - Only the app's own file names: <business id>/<random id>.webp or .jpg.
--   - Product photos: 60 files per business on the free plan (two per product, plus
--     room for changes), 450 on Lite, no cap on Pro.
--   - Payment screenshots: at most 10 that no payment points at; a screenshot a
--     payment points at can't be deleted, so it can't be swapped either.
-- ---------------------------------------------------------------------------

update storage.buckets set file_size_limit = 524288 where id in ('product-images', 'plan-payment-proofs');

-- Not exposed by the API (only "public" is). Used by the Storage policies below.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.storage_has_room(p_bucket text, p_folder text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cap   integer;
  v_count integer;
begin
  if p_bucket = 'plan-payment-proofs' then
    select count(*) into v_count from storage.objects o
     where o.bucket_id = p_bucket and split_part(o.name, '/', 1) = p_folder
       and not exists (select 1 from public.plan_payments pp where pp.screenshot_path = o.name);
    return v_count < 10;
  end if;

  select case when b.plan = 'free' or b.plan_expires_at < now() then 60
              when b.plan = 'lite' then 450 end
    into v_cap
    from public.businesses b where b.id::text = p_folder;
  if v_cap is null then
    return true; -- Pro: no cap
  end if;
  select count(*) into v_count from storage.objects o
   where o.bucket_id = p_bucket and split_part(o.name, '/', 1) = p_folder;
  return v_count < v_cap;
end;
$$;
revoke execute on function private.storage_has_room(text, text) from public;
grant execute on function private.storage_has_room(text, text) to authenticated;

drop policy product_images_owner_insert on storage.objects;
create policy product_images_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images'
              and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b)
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(-thumb)?\.(webp|jpg)$'
              and private.storage_has_room(bucket_id, (storage.foldername(name))[1]));

drop policy plan_proofs_owner_insert on storage.objects;
create policy plan_proofs_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'plan-payment-proofs'
              and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b)
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
              and private.storage_has_room(bucket_id, (storage.foldername(name))[1]));

drop policy plan_proofs_owner_delete on storage.objects;
create policy plan_proofs_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'plan-payment-proofs'
         and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b)
         and not exists (select 1 from public.plan_payments pp where pp.screenshot_path = objects.name));

-- ---------------------------------------------------------------------------
-- Grants for the new functions
-- ---------------------------------------------------------------------------

revoke execute on function public.public_shop(text) from public;
grant execute on function public.public_shop(text) to anon, authenticated;
revoke execute on function public.slug_available(text) from public, anon;
grant execute on function public.slug_available(text) to authenticated;
revoke execute on function public.reserve_old_slug() from public, anon, authenticated;

commit;
