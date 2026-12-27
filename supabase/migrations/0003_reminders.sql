-- 0003_reminders: reminder "sent" time, amount on payment dues, and per-customer totals.
-- Run after 0002, once, in the Supabase SQL editor.

begin;

alter table public.due_items
  add column sent_at      timestamptz,                             -- last time a reminder was sent
  add column amount_paise integer check (amount_paise > 0);        -- for payment dues

-- Server time, every time the app marks a due item as sent (also when sending again).
create function public.stamp_due_sent_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.sent_at := now();
  return new;
end;
$$;

create trigger due_items_stamp_sent_at
  before update of status on public.due_items
  for each row when (new.status = 'sent')
  execute function public.stamp_due_sent_at();

create index on public.due_items (business_id, status, due_date);

-- Totals for each customer. Udhaar balance = delivered orders + done jobs - payments.
-- A negative balance is an advance. security_invoker: the caller's RLS applies,
-- so an owner only ever sees their own customers here.
create view public.customer_summary with (security_invoker = true) as
  select
    c.id as customer_id,
    c.business_id,
    o.orders_count,
    j.jobs_count,
    o.billed_paise + j.billed_paise as billed_paise,
    p.paid_paise,
    o.billed_paise + j.billed_paise - p.paid_paise as balance_paise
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

revoke all on public.customer_summary from anon, authenticated, service_role;
grant select on public.customer_summary to authenticated, service_role;

revoke execute on function public.stamp_due_sent_at() from public, anon, authenticated;

commit;
