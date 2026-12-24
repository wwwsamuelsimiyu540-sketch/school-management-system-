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
      and (ps.starts_at is null or ps.starts_at <= now())
    order by coalesce(ps.starts_at, ps.created_at) desc, ps.created_at desc
    limit 1
  ), false);
$$;
