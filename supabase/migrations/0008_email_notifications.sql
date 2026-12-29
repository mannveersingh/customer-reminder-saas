-- 0008_email_notifications: order emails, and UPI payments that the shop checks by hand.
-- Run after 0007 in the Supabase SQL editor, BEFORE deploying the app version that needs it.
-- The app version before it keeps working after this file has run. Running it twice is safe.

begin;

-- ---------------------------------------------------------------------------
-- 1. Orders: the customer's email (optional) and the UPI payment check
--
--    payment_claim: unpaid -> payment_claimed (the customer sent a UTR)
--                   -> verified (the shop found the money in its bank or UPI app)
--                   or rejected (the customer may send a UTR again).
--    A UPI QR can't tell us that money arrived, so nothing here is ever verified
--    automatically. payment_status (pending / partial / paid) stays what it was: the total
--    of the recorded payments, which udhaar is worked out from.
--
--    Owners can read these columns but not write them: their update grant on orders (0007)
--    lists only status and payment_status.
-- ---------------------------------------------------------------------------

alter table public.orders
  add column if not exists customer_email      text,
  add column if not exists payment_claim       text not null default 'unpaid',
  add column if not exists payment_utr         text,
  add column if not exists payment_claimed_at  timestamptz,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists payment_verified_by uuid;

alter table public.orders
  drop constraint if exists orders_customer_email_check,
  drop constraint if exists orders_payment_claim_check,
  drop constraint if exists orders_payment_utr_check;
alter table public.orders
  add constraint orders_customer_email_check
    check (char_length(customer_email) <= 254 and customer_email ~ '^[^\s@]+@[^\s@]+$'),
  add constraint orders_payment_claim_check
    check (payment_claim in ('unpaid', 'payment_claimed', 'verified', 'rejected')
           and (payment_claim = 'unpaid' or payment_utr is not null)),
  add constraint orders_payment_utr_check
    check (payment_utr ~ '^[A-Z0-9]{12,22}$');

-- One bank payment pays for one order of a business. A rejected UTR may be sent again, for
-- example when the customer first sent it for the wrong order.
create unique index if not exists orders_payment_utr_key on public.orders (business_id, payment_utr)
  where payment_claim in ('payment_claimed', 'verified');

-- ---------------------------------------------------------------------------
-- 2. create_public_order with an email. Everything else is done by the version without one
--    (0007), which stays for orders that have no email.
-- ---------------------------------------------------------------------------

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
  v_order jsonb := public.create_public_order(p_slug, p_request_id, p_items, p_name, p_phone, p_address);
begin
  -- created_at = now() only for an order made in this transaction, so a repeated request
  -- can't put another email on an older order.
  update public.orders
     set customer_email = p_email
   where id = (v_order ->> 'order_id')::uuid
     and created_at = now();
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. The payment check
-- ---------------------------------------------------------------------------

-- What is still to be paid on an order.
create or replace function public.order_due_paise(o public.orders)
returns bigint
language sql stable set search_path = ''
as $$
  select case when o.payment_status = 'paid' then 0
              else greatest(0, o.total_paise - coalesce((select sum(p.amount_paise) from public.payments p
                                                          where p.order_id = o.id), 0)) end
$$;

-- The customer says "I have paid" with a UTR. Only the Worker calls this. The order id is a
-- random uuid that only the customer's phone and the shop know. `changed` is false when the
-- same UTR is sent again (a lost reply), so the shop isn't emailed twice.
create or replace function public.claim_order_payment(p_order_id uuid, p_utr text)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  -- "UTR 4123 4567 8901" and "412345678901" are the same payment.
  v_utr   text := regexp_replace(upper(regexp_replace(p_utr, '\s', '', 'g')), '^UTR(?=[0-9]{12}$)', '');
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if v_order.payment_claim in ('payment_claimed', 'verified') and v_order.payment_utr = v_utr then
    return jsonb_build_object('payment', v_order.payment_claim, 'changed', false);
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'order_cancelled';
  end if;
  if v_order.payment_claim = 'verified' or public.order_due_paise(v_order) = 0 then
    raise exception 'already_paid';
  end if;
  if v_order.payment_claim = 'payment_claimed' then
    raise exception 'already_claimed';
  end if;

  begin
    update public.orders
       set payment_claim = 'payment_claimed', payment_utr = v_utr, payment_claimed_at = now()
     where id = p_order_id;
  exception when unique_violation then
    raise exception 'utr_used';
  end;
  return jsonb_build_object('payment', 'payment_claimed', 'changed', true);
end;
$$;

-- What the customer's order page may know: the state only. No UTR, no email, no name.
create or replace function public.public_order_payment(p_order_id uuid)
returns text
language sql stable set search_path = ''
as $$
  select case when o.payment_claim <> 'verified' and o.payment_status = 'paid' then 'paid'
              when o.payment_claim in ('unpaid', 'rejected') and o.status = 'cancelled' then 'cancelled'
              else o.payment_claim end
    from public.orders o where o.id = p_order_id
$$;

-- The shop checked its bank or UPI app: Verify (true) or Reject (false). Verify also records
-- the payment, so udhaar and payment_status stay right. security definer because owners can't
-- write these columns themselves; the function checks that the order is their own.
create or replace function public.review_order_payment(p_order_id uuid, p_verify boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_due   bigint;
begin
  select * into v_order from public.orders
   where id = p_order_id and business_id in (select public.current_business_ids())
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

-- ---------------------------------------------------------------------------
-- 4. notification_log: one row per email. The address is stored masked (r***@gmail.com).
--    RLS is on; the only policy lets an owner read their own rows. Only the Worker writes.
-- ---------------------------------------------------------------------------

create table if not exists public.notification_log (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  order_id         uuid not null references public.orders (id) on delete cascade,
  kind             text not null check (kind in ('order_placed_owner', 'order_placed_customer', 'payment_claimed',
                                                 'payment_verified', 'order_confirmed', 'order_delivered',
                                                 'order_cancelled')),
  recipient_masked text not null check (char_length(recipient_masked) <= 260 and recipient_masked like '%***@%'),
  -- skipped: a daily limit was reached. sending: started; stays only if the Worker was stopped.
  status           text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'skipped')),
  created_at       timestamptz not null default now()
);
create index if not exists notification_log_business_created on public.notification_log (business_id, created_at);
create index if not exists notification_log_created on public.notification_log (created_at);
-- Each email goes out once per order, even if a request is repeated or a status is switched
-- back and forth. A payment can be claimed again after a rejection.
create unique index if not exists notification_log_once on public.notification_log (order_id, kind)
  where kind <> 'payment_claimed';

alter table public.notification_log enable row level security;
revoke all on public.notification_log from anon, authenticated, service_role;
grant select on public.notification_log to authenticated;
grant select, insert, update on public.notification_log to service_role;

drop policy if exists notification_log_select on public.notification_log;
create policy notification_log_select on public.notification_log
  for select to authenticated
  using (business_id in (select public.current_business_ids()));

-- Everything the Worker needs to write an order's emails. security definer: it reads the
-- owner's login email from auth.users. Only the last 4 characters of the UTR leave here.
-- With p_owner, null unless that user owns the order's business.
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
           'owner_email',    u.email)
    from public.orders o
    join public.businesses b on b.id = o.business_id
    left join auth.users u on u.id = b.owner_id
   where o.id = p_order_id
     and (p_owner is null or b.owner_id = p_owner)
$$;

-- Reserves one email. Returns {"id": ...} to send it, or {"skip": "duplicate" | "limit"}.
-- The limits are per day in India time: one for the business, one for the whole platform.
create or replace function public.begin_notification(
  p_order_id         uuid,
  p_kind             text,
  p_recipient_masked text,
  p_business_limit   integer,
  p_total_limit      integer
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_business uuid;
  v_today    timestamptz := date_trunc('day', now(), 'Asia/Kolkata');
  v_mine     integer;
  v_all      integer;
  v_over     boolean;
  v_id       uuid;
begin
  select business_id into v_business from public.orders where id = p_order_id;
  if not found then
    raise exception 'order_not_found';
  end if;
  -- One at a time, so two emails at the same moment can't both take the last place.
  perform pg_advisory_xact_lock(hashtext('notification_log'));
  select count(*) filter (where business_id = v_business), count(*)
    into v_mine, v_all
    from public.notification_log
   where created_at >= v_today and status <> 'skipped';
  v_over := v_mine >= p_business_limit or v_all >= p_total_limit;

  insert into public.notification_log (business_id, order_id, kind, recipient_masked, status)
  values (v_business, p_order_id, p_kind, p_recipient_masked, case when v_over then 'skipped' else 'sending' end)
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('skip', 'duplicate');
  elsif v_over then
    return jsonb_build_object('skip', 'limit');
  end if;
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.finish_notification(p_id uuid, p_sent boolean)
returns void
language sql set search_path = ''
as $$
  update public.notification_log
     set status = case when p_sent then 'sent' else 'failed' end
   where id = p_id and status = 'sending'
$$;

-- ---------------------------------------------------------------------------
-- 5. Who may call what: the Worker (service_role), except the owner's Verify / Reject.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.create_public_order(text, uuid, jsonb, text, text, text, text),
  public.order_due_paise(public.orders),
  public.claim_order_payment(uuid, text),
  public.public_order_payment(uuid),
  public.review_order_payment(uuid, boolean),
  public.order_for_email(uuid, uuid),
  public.begin_notification(uuid, text, text, integer, integer),
  public.finish_notification(uuid, boolean)
from public, anon, authenticated;

grant execute on function
  public.create_public_order(text, uuid, jsonb, text, text, text, text),
  public.order_due_paise(public.orders),
  public.claim_order_payment(uuid, text),
  public.public_order_payment(uuid),
  public.order_for_email(uuid, uuid),
  public.begin_notification(uuid, text, text, integer, integer),
  public.finish_notification(uuid, boolean)
to service_role;

grant execute on function public.review_order_payment(uuid, boolean) to authenticated;

commit;
