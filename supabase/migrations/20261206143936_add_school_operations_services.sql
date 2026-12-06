create table if not exists public.school_operations_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  module_key text not null check (module_key in ('health_welfare','discipline','boarding','staff_leave','clubs','alumni','transport')),
  title text not null check (length(trim(title)) between 1 and 180),
  category text,
  person_name text,
  reference_no text,
  event_date date,
  end_date date,
  location text,
  assigned_to text,
  status text not null default 'open' check (status in ('open','pending','approved','in_progress','completed','closed','rejected','on_leave','active','inactive')),
  description text,
  details jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists school_operations_records_school_module_date_idx
  on public.school_operations_records (school_id, module_key, event_date desc);
create index if not exists school_operations_records_school_status_idx
  on public.school_operations_records (school_id, status);

alter table public.school_operations_records enable row level security;

drop policy if exists school_operations_records_admin_all on public.school_operations_records;
create policy school_operations_records_admin_all
on public.school_operations_records
for all
to authenticated
using (
  school_id = (select p.school_id from public.profiles p where p.id = (select auth.uid()))
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'administrator'
  )
)
with check (
  school_id = (select p.school_id from public.profiles p where p.id = (select auth.uid()))
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'administrator'
  )
);

grant select, insert, update on public.school_operations_records to authenticated;
