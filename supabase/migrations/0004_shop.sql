-- 0004_shop: product photos, public ordering through the Worker, payments against orders.
-- Run after 0003, once, in the Supabase SQL editor.

begin;

-- ---------------------------------------------------------------------------
-- Product photos live in Storage. The row keeps the file path, not a URL:
--   <business_id>/<random>.webp (or .jpg), with a "-thumb" copy next to it.
-- A product can only point at a file in its own business folder.
-- ---------------------------------------------------------------------------

alter table public.products drop constraint products_image_url_check;
alter table public.products rename column image_url to image_path;
alter table public.products add constraint products_image_path_check check (
  image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
  and split_part(image_path, '/', 1) = business_id::text
);
alter view public.public_products rename column image_url to image_path;

-- Public bucket: anyone can view photos. Storage itself refuses other file types
-- and files over 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Only an owner can add or remove files, and only in their own business folder.
create policy product_images_owner_read on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images'
         and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b));

create policy product_images_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images'
              and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b));

create policy product_images_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images'
         and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b));

-- ---------------------------------------------------------------------------
-- Orders and payments
-- ---------------------------------------------------------------------------

alter table public.orders
  add column customer_address text check (char_length(customer_address) <= 500),
  -- Sent by the shop page. The same request again returns the first order (no duplicates).
  add column request_id uuid,
  add constraint orders_request_id_key unique (business_id, request_id),
  add constraint orders_id_business_key unique (id, business_id);

alter table public.payments
  add column order_id uuid,
  add constraint payments_order_fkey foreign key (order_id, business_id)
    references public.orders (id, business_id) on delete set null (order_id);
create index on public.payments (order_id);

-- An order's payment status follows the payments recorded against it.
create function public.sync_order_payment_status()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_ids uuid[] := '{}';
  v_id  uuid;
begin
  if tg_op <> 'INSERT' then
    v_ids := v_ids || old.order_id;
  end if;
  if tg_op <> 'DELETE' then
    v_ids := v_ids || new.order_id;
  end if;

  foreach v_id in array v_ids loop
    continue when v_id is null;
    update public.orders o
       set payment_status = case
             when p.paid > 0 and p.paid >= o.total_paise then 'paid'
             when p.paid > 0 then 'partial'
             else 'pending'
           end
      from (select coalesce(sum(amount_paise), 0) as paid
              from public.payments
             where order_id = v_id) p
     where o.id = v_id;
  end loop;
  return null;
end;
$$;

create trigger payments_sync_order_status
  after insert or update or delete on public.payments
  for each row execute function public.sync_order_payment_status();

-- ---------------------------------------------------------------------------
-- Public orders. Only the Worker calls this (service_role), after it has checked
-- the input, the rate limits and Turnstile. Everything happens in one transaction.
-- Errors are raised as short codes that the Worker turns into messages.
-- ---------------------------------------------------------------------------

create function public.public_order_json(o public.orders, b public.businesses)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'order_id',          o.id,
    'code',              upper(left(o.id::text, 6)),
    'total_paise',       o.total_paise,
    'items',             o.items,
    'created_at',        o.created_at,
    'customer_name',     o.customer_name,
    'customer_phone',    o.customer_phone,
    'customer_address',  o.customer_address,
    'business_name',     b.name,
    'business_whatsapp', b.whatsapp_number,
    'business_upi',      b.upi_id
  )
$$;

create function public.create_public_order(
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

  -- The phone lost the reply and sent the same order again: return the first one.
  select * into v_order from public.orders where business_id = v_biz.id and request_id = p_request_id;
  if found then
    return public.public_order_json(v_order, v_biz);
  end if;

  if not v_biz.is_open then
    raise exception 'shop_closed';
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
      return public.public_order_json(v_order, v_biz);
  end;

  -- Reorder reminders for products that have reorder_days. Buying the same product
  -- again moves the open reminder instead of adding another one. source_id = product.
  if v_customer is not null and not coalesce(v_opted_out, false) then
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
  end if;

  return public.public_order_json(v_order, v_biz);
end;
$$;

revoke execute on function public.create_public_order(text, uuid, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function public.create_public_order(text, uuid, jsonb, text, text, text) to service_role;
revoke execute on function public.public_order_json(public.orders, public.businesses) from public, anon, authenticated;
grant execute on function public.public_order_json(public.orders, public.businesses) to service_role;
revoke execute on function public.sync_order_payment_status() from public, anon, authenticated;

commit;
