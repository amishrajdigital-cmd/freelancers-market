-- freelancers-market — core schema
-- Requires: auth schema (Supabase). Apply with `supabase db push` or in SQL editor.

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- ───────────────────────── enums ─────────────────────────

create type public.user_role as enum ('client', 'freelancer', 'admin');
create type public.gig_status as enum ('draft', 'active', 'paused', 'removed');
create type public.project_status as enum ('open', 'in_progress', 'closed', 'cancelled');
create type public.proposal_status as enum ('pending', 'accepted', 'rejected', 'withdrawn');
create type public.order_status as enum ('pending', 'in_progress', 'delivered', 'completed', 'disputed', 'cancelled');
create type public.payment_status as enum ('created', 'authorized', 'captured', 'released', 'refunded', 'failed');
create type public.dispute_status as enum ('open', 'under_review', 'resolved', 'rejected');

-- ───────────────────────── helper: updated_at ─────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ───────────────────────── profiles ─────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'client',
  full_name text,
  headline text,
  bio text,
  avatar_url text,
  country text,
  hourly_rate_cents integer check (hourly_rate_cents >= 0),
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Extension of auth.users; one row per user, created by trigger.';

-- ───────────────────────── taxonomy ─────────────────────────

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  parent_id uuid references public.categories (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.freelancer_skills (
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  primary key (freelancer_id, skill_id)
);

-- ───────────────────────── gigs ─────────────────────────

create table public.gigs (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  title text not null check (char_length(title) between 8 and 120),
  slug text not null unique,
  description text not null check (char_length(description) between 50 and 10000),
  price_cents integer not null check (price_cents > 0),
  delivery_days integer not null default 7 check (delivery_days between 1 and 365),
  revisions integer not null default 1 check (revisions between 0 and 20),
  cover_image_path text,
  status public.gig_status not null default 'draft',
  avg_rating numeric(3, 2),
  review_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_gigs_freelancer on public.gigs (freelancer_id);
create index idx_gigs_category on public.gigs (category_id);
create index idx_gigs_status on public.gigs (status);
create index idx_gigs_search on public.gigs using gin (to_tsvector('english', title || ' ' || description));

-- ───────────────────────── projects (client briefs) ─────────────────────────

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  title text not null check (char_length(title) between 8 and 120),
  slug text not null unique,
  description text not null check (char_length(description) between 50 and 10000),
  budget_min_cents integer check (budget_min_cents >= 0),
  budget_max_cents integer check (budget_max_cents >= 0),
  deadline date,
  status public.project_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_budget_range check (budget_max_cents is null or budget_min_cents is null or budget_max_cents >= budget_min_cents)
);

create index idx_projects_client on public.projects (client_id);
create index idx_projects_status on public.projects (status);

-- ───────────────────────── proposals ─────────────────────────

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  cover_letter text not null check (char_length(cover_letter) between 50 and 5000),
  bid_cents integer not null check (bid_cents > 0),
  delivery_days integer not null default 7 check (delivery_days between 1 and 365),
  status public.proposal_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, freelancer_id)
);

create index idx_proposals_project on public.proposals (project_id);
create index idx_proposals_freelancer on public.proposals (freelancer_id);

-- ───────────────────────── orders ─────────────────────────

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  gig_id uuid not null references public.gigs (id) on delete restrict,
  client_id uuid not null references public.profiles (id) on delete restrict,
  freelancer_id uuid not null references public.profiles (id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  platform_fee_cents integer not null default 0 check (platform_fee_cents >= 0),
  status public.order_status not null default 'pending',
  started_at timestamptz,
  delivered_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_orders_gig on public.orders (gig_id);
create index idx_orders_client on public.orders (client_id);
create index idx_orders_freelancer on public.orders (freelancer_id);
create index idx_orders_status on public.orders (status);

-- ───────────────────────── deliverables ─────────────────────────

create table public.order_deliverables (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  file_path text not null,
  note text,
  delivered_at timestamptz not null default now()
);

create index idx_deliverables_order on public.order_deliverables (order_id);

-- ───────────────────────── reviews ─────────────────────────

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  unique (order_id, author_id)
);

create index idx_reviews_order on public.reviews (order_id);

-- keep gig aggregates fresh without per-page aggregation
create or replace function public.refresh_gig_rating()
returns trigger
language plpgsql
as $$
declare
  v_gig_id uuid;
begin
  select o.gig_id into v_gig_id
  from public.orders o
  where o.id = coalesce(new.order_id, old.order_id);

  if v_gig_id is not null then
    update public.gigs g
    set avg_rating = sub.avg_rating,
        review_count = sub.review_count
    from (
      select round(avg(r.rating)::numeric, 2) as avg_rating, count(*) as review_count
      from public.reviews r
      join public.orders o2 on o2.id = r.order_id
      where o2.gig_id = v_gig_id
    ) sub
    where g.id = v_gig_id;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger trg_reviews_rating
after insert or delete on public.reviews
for each row execute function public.refresh_gig_rating();

-- ───────────────────────── messaging ─────────────────────────

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  last_message_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.conversation_participants (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (conversation_id, user_id)
);

create index idx_participants_user on public.conversation_participants (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index idx_messages_conversation on public.messages (conversation_id, created_at);

-- ───────────────────────── notifications ─────────────────────────

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_notifications_user on public.notifications (user_id, created_at desc);

-- ───────────────────────── disputes ─────────────────────────

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  opened_by uuid not null references public.profiles (id) on delete restrict,
  reason text not null check (char_length(reason) between 10 and 5000),
  status public.dispute_status not null default 'open',
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_disputes_order on public.disputes (order_id);

-- ───────────────────────── payments (Razorpay) ─────────────────────────

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  provider text not null default 'razorpay',
  provider_ref text not null unique,
  amount_cents integer not null check (amount_cents > 0),
  status public.payment_status not null default 'created',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_payments_order on public.payments (order_id);

-- ───────────────────────── audit log ─────────────────────────

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);

-- ───────────────────────── shared triggers ─────────────────────────

-- keep profiles.role immutable by its owner (promotions go through admins/API only)
create or replace function public.prevent_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and old.role <> 'admin' then
    raise exception 'role changes must be performed by an administrator';
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'gigs', 'projects', 'proposals', 'orders', 'payments'
  ]
  loop
    execute format(
      'create trigger trg_%s_updated_at before update on public.%I
       for each row execute function public.set_updated_at();', t, t
    );
  end loop;
end;
$$;

create trigger trg_profiles_role_guard
before update on public.profiles
for each row execute function public.prevent_role_change();

-- create a profile for every new auth user
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
