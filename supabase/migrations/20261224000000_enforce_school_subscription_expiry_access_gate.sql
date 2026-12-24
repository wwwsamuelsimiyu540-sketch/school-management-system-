create schema if not exists private;

create or replace function private.school_subscription_current(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce((
    select
      lower(coalesce(ps.status, '')) in ('active', 'trial')
      and (ps.starts_at is null or ps.starts_at <= now())
      and (ps.ends_at is null or ps.ends_at > now())
    from public.platform_subscriptions ps
    where ps.school_id = p_school_id
    order by coalesce(ps.starts_at, ps.created_at) desc, ps.created_at desc
    limit 1
  ), false);
$$;

revoke all on function private.school_subscription_current(uuid) from public;
grant usage on schema private to authenticated;
grant execute on function private.school_subscription_current(uuid) to authenticated;

drop policy if exists "school can read own subscription" on public.platform_subscriptions;
create policy "school can read own subscription"
on public.platform_subscriptions
for select
to authenticated
using (
  school_id = (
    select p.school_id from public.profiles p
    where p.id = (select auth.uid())
  )
);

do $$
declare
  t record;
  policy_name text;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join information_schema.columns col
      on col.table_schema = 'public'
     and col.table_name = c.relname
     and col.column_name = 'school_id'
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity = true
      and c.relname not in ('profiles', 'platform_subscriptions')
  loop
    policy_name := 'subscription access gate';
    execute format('drop policy if exists %I on public.%I', policy_name, t.relname);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using (public.is_platform_developer() or private.school_subscription_current(school_id)) with check (public.is_platform_developer() or private.school_subscription_current(school_id))',
      policy_name, t.relname
    );
  end loop;
end
$$;
