-- freelancers-market — Phase 3: authentication & profiles
-- Account status, client profile fields, freelancer education, and safe
-- role assignment at signup.

-- ───────────────────────── account status ─────────────────────────

alter table public.profiles
  add column if not exists status text
    not null default 'active'
    check (status in ('active', 'suspended', 'deactivated')),
  add column if not exists city text,
  add column if not exists industry text,
  add column if not exists company_logo_path text;

-- ───────────────────────── freelancer education ─────────────────────────

create table public.profile_education (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  school text not null check (char_length(school) between 2 and 120),
  degree text check (char_length(degree) <= 120),
  field_of_study text check (char_length(field_of_study) <= 120),
  start_year integer check (start_year between 1950 and 2100),
  end_year integer check (end_year between 1950 and 2100),
  created_at timestamptz not null default now(),
  constraint chk_education_years check (end_year is null or start_year is null or end_year >= start_year)
);

create index idx_profile_education_freelancer on public.profile_education (freelancer_id);

alter table public.profile_education enable row level security;
create policy profile_education_select on public.profile_education for select using (true);
create policy profile_education_write_own on public.profile_education
  for all using (freelancer_id = auth.uid())
  with check (freelancer_id = auth.uid());

-- ───────────────────────── safe signup role assignment ─────────────────────────
-- Users may only self-assign 'freelancer'; everything else defaults to 'client'.
-- 'admin' can never come from signup metadata. Profile rows are created by this
-- SECURITY DEFINER trigger, so raw_user_meta_data is untrusted input.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, avatar_url, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    case
      when new.raw_user_meta_data ->> 'role' = 'freelancer' then 'freelancer'::public.user_role
      else 'client'::public.user_role
    end
  );
  return new;
end;
$$;
