-- Read-only subscription summary for the administrator's own school.
-- No payment references or other schools' records are exposed.
create or replace function public.school_admin_subscription_summary()
returns table(plan_name text, status text, amount_kes numeric, billing_cycle text, ends_at date, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select s.plan_name::text, s.status::text, s.amount_kes::numeric,
         s.billing_cycle::text, s.ends_at::date, s.created_at::timestamptz
  from public.platform_subscriptions s
  where s.school_id = (
    select p.school_id from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('administrator', 'school_admin')
    limit 1
  )
  order by s.created_at desc nulls last, s.id desc;
$$;
revoke all on function public.school_admin_subscription_summary() from public, anon;
grant execute on function public.school_admin_subscription_summary() to authenticated;
