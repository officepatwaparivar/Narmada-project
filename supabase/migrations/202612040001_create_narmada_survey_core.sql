-- Initial Narmada Biodiversity Survey schema
create extension if not exists pgcrypto;

create table public.districts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null default 0,
  source_pdf_heading text,
  created_at timestamptz not null default now()
);
create table public.janpads (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete restrict,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (district_id, name)
);
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  pin_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.admin_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create table public.district_assignments (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete restrict,
  team_id uuid not null references public.teams(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  assigned_by text,
  active boolean not null default true,
  unique (district_id, team_id)
);
create unique index one_active_team_per_district
  on public.district_assignments(district_id) where active = true;
create table public.villages (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete restrict,
  janpad_id uuid not null references public.janpads(id) on delete restrict,
  name text not null,
  normalized_name text not null,
  distance_km numeric(8,2),
  pdf_page integer,
  pdf_status text,
  is_previously_surveyed boolean not null default false,
  source_verified boolean not null default false,
  is_team_added boolean not null default false,
  added_by_team_id uuid references public.teams(id) on delete set null,
  approval_status text not null default 'approved'
    check (approval_status in ('pending','approved','rejected','inactive')),
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (janpad_id, normalized_name)
);
create table public.village_tasks (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id) on delete cascade,
  task_type text not null check (task_type in (
    'biodiversity_form','form_photos_drive','hard_copy_office','bmc_form_drive'
  )),
  status text not null default 'pending' check (status in ('pending','completed')),
  completed_by_team_id uuid references public.teams(id) on delete set null,
  completed_at timestamptz,
  remarks text,
  updated_at timestamptz not null default now(),
  unique (village_id, task_type),
  check ((status = 'pending' and completed_at is null) or (status = 'completed' and completed_at is not null))
);
create table public.activity_logs (
  id bigint generated always as identity primary key,
  actor_type text not null check (actor_type in ('admin','team','system')),
  actor_team_id uuid references public.teams(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index janpads_district_idx on public.janpads(district_id);
create index assignments_team_active_idx on public.district_assignments(team_id) where active = true;
create index villages_district_idx on public.villages(district_id);
create index villages_janpad_idx on public.villages(janpad_id);
create index villages_history_idx on public.villages(is_previously_surveyed);
create index villages_approval_idx on public.villages(approval_status);
create index tasks_village_idx on public.village_tasks(village_id);
create index activity_created_idx on public.activity_logs(created_at desc);
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger villages_set_updated_at before update on public.villages
for each row execute function public.set_updated_at();
alter table public.districts enable row level security;
alter table public.janpads enable row level security;
alter table public.teams enable row level security;
alter table public.admin_settings enable row level security;
alter table public.district_assignments enable row level security;
alter table public.villages enable row level security;
alter table public.village_tasks enable row level security;
alter table public.activity_logs enable row level security;
revoke all on public.districts, public.janpads, public.teams, public.admin_settings,
public.district_assignments, public.villages, public.village_tasks, public.activity_logs
from anon, authenticated;
