-- 0006_plans_admin: paying for a plan, the admin review, payment totals, the udhaar list.
-- Run after 0005, once, in the Supabase SQL editor.

begin;

-- ---------------------------------------------------------------------------
-- Plan payments: the owner pays by UPI, then sends the UTR (and a screenshot).
-- ---------------------------------------------------------------------------

alter table public.plan_payments
  add column period text not null default 'monthly' check (period in ('monthly', 'yearly')),
  add column screenshot_path text,
  add column review_note text check (char_length(review_note) <= 200),
  add column reviewed_at timestamptz,
  add constraint plan_payments_screenshot_check check (
    screenshot_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and split_part(screenshot_path, '/', 1) = business_id::text
  );

-- The same UTR can't be sent twice (a rejected one can be sent again).
create unique index plan_payments_reference_key on public.plan_payments (upper(reference))
  where status <> 'rejected';

-- Owners send only these columns. The status stays 'pending' (0001 policy).
revoke insert on public.plan_payments from authenticated;
grant insert (business_id, plan, period, amount_paise, method, reference, screenshot_path)
  on public.plan_payments to authenticated;

-- Admins no longer change the status directly: admin_review_plan_payment() below
-- does it together with the plan change, so the two can't get out of step.
revoke update on public.plan_payments from authenticated;

-- At most 3 payments waiting per business, so one account can't flood the admin's list.
create function public.limit_pending_plan_payments()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Lock the business row so two payments sent at the same moment are counted in turn.
  perform 1 from public.businesses where id = new.business_id for no key update;
  if (select count(*) from public.plan_payments
       where business_id = new.business_id and status = 'pending') > 3 then
    raise exception 'You already have 3 payments waiting to be checked. Please wait until we check them.';
  end if;
  return null;
end;
$$;

create trigger plan_payments_limit_pending
  after insert on public.plan_payments
  for each row execute function public.limit_pending_plan_payments();

revoke execute on function public.limit_pending_plan_payments() from public, anon, authenticated;

-- Screenshots are private: the owner's business folder, readable by admins.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plan-payment-proofs', 'plan-payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy plan_proofs_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'plan-payment-proofs'
              and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b));

create policy plan_proofs_read on storage.objects
  for select to authenticated
  using (bucket_id = 'plan-payment-proofs'
         and ((storage.foldername(name))[1] in (select b::text from public.current_business_ids() b)
              or (select public.is_admin())));

create policy plan_proofs_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'plan-payment-proofs'
         and (storage.foldername(name))[1] in (select b::text from public.current_business_ids() b));

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

-- Businesses with their customer count. Admins see counts only, never customer details.
create function public.admin_list_businesses(p_search text default '')
returns table (
  id uuid, name text, slug text, type text, plan text, plan_expires_at timestamptz,
  created_at timestamptz, customers bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = 'insufficient_privilege';
  end if;
  return query
    select b.id, b.name, b.slug, b.type, b.plan, b.plan_expires_at, b.created_at,
           (select count(*) from public.customers c where c.business_id = b.id)
      from public.businesses b
     where coalesce(trim(p_search), '') = ''
        or b.name ilike '%' || trim(p_search) || '%'
        or b.slug ilike '%' || trim(p_search) || '%'
     order by b.created_at desc
     limit 200;
end;
$$;

-- Verify: the business gets the plan for 30 days (monthly) or 365 days (yearly).
-- Renewing the same plan before it ends adds to the current end date; anything else
-- starts now. Reject: nothing changes except the payment. Both changes are written to
-- audit_log by the triggers from 0001, with the admin as the actor.
create function public.admin_review_plan_payment(p_payment_id uuid, p_verify boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay     public.plan_payments%rowtype;
  v_biz     public.businesses%rowtype;
  v_expires timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = 'insufficient_privilege';
  end if;

  select * into v_pay from public.plan_payments where id = p_payment_id for update;
  if not found then
    raise exception 'Payment not found.';
  end if;
  if v_pay.status <> 'pending' then
    raise exception 'This payment was already reviewed.';
  end if;

  if p_verify then
    select * into v_biz from public.businesses where id = v_pay.business_id for no key update;
    v_expires := case when v_biz.plan = v_pay.plan and v_biz.plan_expires_at > now()
                      then v_biz.plan_expires_at else now() end
                 + case v_pay.period when 'yearly' then interval '365 days' else interval '30 days' end;
    update public.businesses set plan = v_pay.plan, plan_expires_at = v_expires where id = v_biz.id;
  end if;

  update public.plan_payments
     set status = case when p_verify then 'verified' else 'rejected' end,
         review_note = nullif(left(trim(coalesce(p_note, '')), 200), ''),
         reviewed_at = now()
   where id = v_pay.id;

  return jsonb_build_object(
    'status', case when p_verify then 'verified' else 'rejected' end,
    'plan_expires_at', v_expires
  );
end;
$$;

revoke execute on function public.admin_list_businesses(text) from public, anon;
grant execute on function public.admin_list_businesses(text) to authenticated;
revoke execute on function public.admin_review_plan_payment(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_plan_payment(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Payments page
-- ---------------------------------------------------------------------------

-- Count and total of a business's payments since a date, for one method or all.
-- Runs with the caller's rights, so RLS applies.
create function public.payment_totals(p_business_id uuid, p_from date default null, p_method text default null)
returns table (payments bigint, total_paise bigint)
language sql
stable
set search_path = ''
as $$
  select count(*), coalesce(sum(amount_paise), 0)
    from public.payments
   where business_id = p_business_id
     and (p_from is null or paid_on >= p_from)
     and (p_method is null or method = p_method)
$$;

revoke execute on function public.payment_totals(uuid, date, text) from public, anon;
grant execute on function public.payment_totals(uuid, date, text) to authenticated;

-- The udhaar list needs names and phones next to the balances. New columns go at the end.
create or replace view public.customer_summary with (security_invoker = true) as
  select
    c.id as customer_id,
    c.business_id,
    o.orders_count,
    j.jobs_count,
    o.billed_paise + j.billed_paise as billed_paise,
    p.paid_paise,
    o.billed_paise + j.billed_paise - p.paid_paise as balance_paise,
    c.name,
    c.phone,
    c.opt_out_reminders
  from public.customers c
  cross join lateral (
    select count(*) filter (where status <> 'cancelled') as orders_count,
           coalesce(sum(total_paise) filter (where status = 'delivered'), 0) as billed_paise
      from public.orders
     where customer_id = c.id
  ) o
  cross join lateral (
    select count(*) filter (where status <> 'cancelled') as jobs_count,
           coalesce(sum(amount_paise) filter (where status = 'done'), 0) as billed_paise
      from public.jobs
     where customer_id = c.id
  ) j
  cross join lateral (
    select coalesce(sum(amount_paise), 0) as paid_paise
      from public.payments
     where customer_id = c.id
  ) p;

commit;
