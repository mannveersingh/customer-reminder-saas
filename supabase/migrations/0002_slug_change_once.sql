-- 0002_slug_change_once: an owner may change their public link (slug) only once.
-- Run after 0001_init.sql, once, in the Supabase SQL editor.
--
-- slug_changed_at is null until the first change. Owners cannot write this column
-- (their update grant in 0001 lists only specific columns), so they cannot reset it.
-- Support can allow one more change from the SQL editor:
--   update public.businesses set slug_changed_at = null where slug = 'their-slug';

begin;

alter table public.businesses add column slug_changed_at timestamptz;

create function public.limit_slug_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.slug is distinct from old.slug then
    if old.slug_changed_at is not null then
      raise exception 'Your link was already changed once. Contact support to change it again.';
    end if;
    new.slug_changed_at := now();
  end if;
  return new;
end;
$$;

create trigger businesses_slug_change_once
  before update of slug on public.businesses
  for each row execute function public.limit_slug_change();

revoke execute on function public.limit_slug_change() from public, anon, authenticated;

commit;
