-- Paper backend schema for Supabase.
-- Run this once in the Supabase SQL editor for your project.

create table if not exists public.tasks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  completed boolean not null default false,
  starred boolean not null default false,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  due_date text,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  archived boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.milestones (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  goal_id text not null,
  title text not null,
  completed boolean not null default false,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade
);

create table if not exists public.user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_milestones_goal on public.milestones(user_id, goal_id);

alter table public.tasks enable row level security;
alter table public.goals enable row level security;
alter table public.milestones enable row level security;
alter table public.user_state enable row level security;

drop policy if exists "paper_tasks_owner" on public.tasks;
create policy "paper_tasks_owner" on public.tasks
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "paper_goals_owner" on public.goals;
create policy "paper_goals_owner" on public.goals
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "paper_milestones_owner" on public.milestones;
create policy "paper_milestones_owner" on public.milestones
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "paper_user_state_owner" on public.user_state;
create policy "paper_user_state_owner" on public.user_state
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.tasks, public.goals, public.milestones, public.user_state from anon;
grant select, insert, update, delete on public.tasks, public.goals, public.milestones, public.user_state to authenticated;
