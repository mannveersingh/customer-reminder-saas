-- 0005_service: machines with service schedules, finishing jobs, AMC reminders.
-- Run after 0004, once, in the Supabase SQL editor.

begin;

-- ---------------------------------------------------------------------------
-- Machines (assets): a service schedule, and reminders that follow it
-- ---------------------------------------------------------------------------

alter table public.assets
  add column service_interval_days integer check (service_interval_days between 1 and 3650),
  add column last_service_on date;

-- Reminders made from a machine point at it, so deleting the machine deletes them.
alter table public.due_items
  add column asset_id uuid,
  add constraint due_items_asset_fkey foreign key (asset_id, business_id)
    references public.assets (id, business_id) on delete cascade;
create index on public.due_items (asset_id);

-- Keeps a machine's open service and AMC reminders in step with the machine:
--   service due = last service (or installed_on, or today) + service_interval_days
--   AMC due     = amc_expires_on - 15 days
-- A new last service date means a service was done: the open service reminder is
-- marked done and the next one is added. Clearing a date dismisses its reminder.
-- Runs with the caller's rights, so RLS applies as usual.
create function public.sync_asset_dues()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_today   date := (now() at time zone 'Asia/Kolkata')::date;
  -- "Voltas AC", or just "AC". Same as assetLabel() in the web app.
  v_title   text := case when coalesce(trim(new.brand), '') = '' then new.type
                         else trim(new.brand) || ' ' || new.type end;
  v_service date := coalesce(new.last_service_on, new.installed_on, v_today) + new.service_interval_days;
  v_amc     date := new.amc_expires_on - 15;
  v_open    text[] := array['pending', 'sent', 'snoozed'];
begin
  if tg_op = 'INSERT' then
    if v_service is not null then
      insert into public.due_items (business_id, customer_id, asset_id, kind, title, due_date)
      values (new.business_id, new.customer_id, new.id, 'service', v_title, v_service);
    end if;
    if v_amc is not null then
      insert into public.due_items (business_id, customer_id, asset_id, kind, title, due_date)
      values (new.business_id, new.customer_id, new.id, 'amc', v_title, v_amc);
    end if;
    return null;
  end if;

  -- Service
  if new.last_service_on is not null and new.last_service_on is distinct from old.last_service_on then
    update public.due_items set status = 'done'
     where asset_id = new.id and business_id = new.business_id and kind = 'service' and status = any (v_open);
    if v_service is not null then
      insert into public.due_items (business_id, customer_id, asset_id, kind, title, due_date)
      values (new.business_id, new.customer_id, new.id, 'service', v_title, v_service);
    end if;
  elsif new.service_interval_days is distinct from old.service_interval_days
     or new.installed_on is distinct from old.installed_on
     or new.last_service_on is distinct from old.last_service_on then
    if v_service is null then
      update public.due_items set status = 'dismissed'
       where asset_id = new.id and business_id = new.business_id and kind = 'service' and status = any (v_open);
    else
      update public.due_items set due_date = v_service, status = 'pending'
       where asset_id = new.id and business_id = new.business_id and kind = 'service' and status = any (v_open);
      if not found then
        insert into public.due_items (business_id, customer_id, asset_id, kind, title, due_date)
        values (new.business_id, new.customer_id, new.id, 'service', v_title, v_service);
      end if;
    end if;
  end if;

  -- AMC
  if new.amc_expires_on is distinct from old.amc_expires_on then
    if v_amc is null then
      update public.due_items set status = 'dismissed'
       where asset_id = new.id and business_id = new.business_id and kind = 'amc' and status = any (v_open);
    else
      update public.due_items set due_date = v_amc, status = 'pending'
       where asset_id = new.id and business_id = new.business_id and kind = 'amc' and status = any (v_open);
      if not found then
        insert into public.due_items (business_id, customer_id, asset_id, kind, title, due_date)
        values (new.business_id, new.customer_id, new.id, 'amc', v_title, v_amc);
      end if;
    end if;
  end if;

  -- New name or brand: the open reminders say it too.
  if new.type is distinct from old.type or new.brand is distinct from old.brand then
    update public.due_items set title = v_title
     where asset_id = new.id and business_id = new.business_id and status = any (v_open);
  end if;
  return null;
end;
$$;

create trigger assets_sync_dues
  after insert or update on public.assets
  for each row execute function public.sync_asset_dues();

-- ---------------------------------------------------------------------------
-- Jobs: a note for the technician, a cancel reason, the day it was done
-- ---------------------------------------------------------------------------

alter table public.jobs
  add column note text check (char_length(note) <= 500),
  add column cancel_reason text check (char_length(cancel_reason) <= 200),
  add column done_on date,
  add constraint jobs_id_business_key unique (id, business_id);
create index on public.jobs (business_id, status, scheduled_on);

create function public.stamp_job_done()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    new.done_on := coalesce(new.done_on, (now() at time zone 'Asia/Kolkata')::date);
  end if;
  return new;
end;
$$;

create trigger jobs_stamp_done
  before update of status on public.jobs
  for each row execute function public.stamp_job_done();

-- A finished job on a machine is that machine's latest service. The machine's
-- trigger above then closes the open service reminder and adds the next one.
create function public.after_job_done()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.asset_id is not null then
    update public.assets set last_service_on = new.done_on
     where id = new.asset_id and business_id = new.business_id;
  end if;
  return null;
end;
$$;

create trigger jobs_after_done
  after update of status on public.jobs
  for each row when (new.status = 'done' and old.status is distinct from 'done')
  execute function public.after_job_done();

-- Payments against a job set the job's payment status, like orders in 0004.
alter table public.payments
  add column job_id uuid,
  add constraint payments_job_fkey foreign key (job_id, business_id)
    references public.jobs (id, business_id) on delete set null (job_id);
create index on public.payments (job_id);

create function public.sync_job_payment_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ids uuid[] := '{}';
  v_id  uuid;
begin
  if tg_op <> 'INSERT' then
    v_ids := v_ids || old.job_id;
  end if;
  if tg_op <> 'DELETE' then
    v_ids := v_ids || new.job_id;
  end if;

  foreach v_id in array v_ids loop
    continue when v_id is null;
    update public.jobs j
       set payment_status = case
             when p.paid > 0 and p.paid >= j.amount_paise then 'paid'
             when p.paid > 0 then 'partial'
             else 'pending'
           end
      from (select coalesce(sum(amount_paise), 0) as paid
              from public.payments
             where job_id = v_id) p
     where j.id = v_id;
  end loop;
  return null;
end;
$$;

create trigger payments_sync_job_status
  after insert or update or delete on public.payments
  for each row execute function public.sync_job_payment_status();

-- Marks a job done and records what the customer paid, in one step, so a job is
-- never left half done. Runs with the caller's rights: RLS limits it to the owner's jobs.
-- Returns the machine's next service date, if it has a schedule.
create function public.complete_job(p_job_id uuid, p_paid_paise integer, p_method text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_job  public.jobs%rowtype;
  v_next date;
begin
  if p_paid_paise is null or p_paid_paise < 0 then
    raise exception 'Enter a valid amount.';
  end if;

  update public.jobs set status = 'done'
   where id = p_job_id and status = 'pending'
   returning * into v_job;
  if not found then
    raise exception 'This job is already done or cancelled.';
  end if;

  if p_paid_paise > 0 then
    if p_paid_paise > v_job.amount_paise then
      raise exception 'The payment is more than the job amount.';
    end if;
    insert into public.payments (business_id, customer_id, job_id, amount_paise, method, paid_on, note)
    values (v_job.business_id, v_job.customer_id, v_job.id, p_paid_paise, p_method, v_job.done_on,
            left('Job: ' || v_job.title, 500));
  end if;

  select d.due_date into v_next
    from public.due_items d
   where d.asset_id = v_job.asset_id and d.business_id = v_job.business_id
     and d.kind = 'service' and d.status = 'pending'
   order by d.due_date
   limit 1;
  return jsonb_build_object('next_service_on', v_next);
end;
$$;

revoke execute on function public.complete_job(uuid, integer, text) from public, anon;
grant execute on function public.complete_job(uuid, integer, text) to authenticated;

revoke execute on function
  public.sync_asset_dues(),
  public.stamp_job_done(),
  public.after_job_done(),
  public.sync_job_payment_status()
from public, anon, authenticated;

commit;
