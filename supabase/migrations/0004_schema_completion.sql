-- freelancers-market — schema completion (Phase 2)
-- Adds profile enrichment, gig packages, portfolio, financial records,
-- dispute evidence, saved items and moderation reports.

-- ───────────────────────── profile enrichment ─────────────────────────

alter table public.profiles
  add column if not exists experience_level text
    check (experience_level in ('entry', 'intermediate', 'expert')),
  add column if not exists languages text[] not null default '{}',
  add column if not exists availability text
    not null default 'available'
    check (availability in ('available', 'limited', 'unavailable')),
  add column if not exists company_name text,
  add column if not exists company_description text,
  add column if not exists website text;

-- ───────────────────────── portfolio ─────────────────────────

create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text check (char_length(description) <= 2000),
  image_path text,
  project_url text,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index idx_portfolio_freelancer on public.portfolio_items (freelancer_id, display_order);

alter table public.portfolio_items enable row level security;
create policy portfolio_select on public.portfolio_items for select using (true);
create policy portfolio_write_own on public.portfolio_items
  for all using (freelancer_id = auth.uid())
  with check (freelancer_id = auth.uid());

-- ───────────────────────── gig packages ─────────────────────────

create table public.gig_packages (
  id uuid primary key default gen_random_uuid(),
  gig_id uuid not null references public.gigs (id) on delete cascade,
  tier text not null check (tier in ('basic', 'standard', 'premium')),
  name text not null check (char_length(name) between 3 and 80),
  description text not null check (char_length(description) between 10 and 1000),
  price_cents integer not null check (price_cents > 0),
  delivery_days integer not null check (delivery_days between 1 and 365),
  revisions integer not null default 1 check (revisions between 0 and 20),
  features text[] not null default '{}',
  unique (gig_id, tier)
);

create index idx_gig_packages_gig on public.gig_packages (gig_id);

alter table public.gig_packages enable row level security;
create policy gig_packages_select on public.gig_packages
  for select using (
    exists (
      select 1 from public.gigs g
      where g.id = gig_id
        and (g.status = 'active' or g.freelancer_id = auth.uid() or public.is_admin())
    )
  );
create policy gig_packages_write_own on public.gig_packages
  for all using (
    exists (
      select 1 from public.gigs g
      where g.id = gig_id and g.freelancer_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.gigs g
      where g.id = gig_id and g.freelancer_id = auth.uid()
    )
  );

-- ───────────────────────── payouts ─────────────────────────

create type public.payout_status as enum ('pending', 'processing', 'paid', 'failed');

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references public.profiles (id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  status public.payout_status not null default 'pending',
  provider text not null default 'razorpay',
  provider_ref text unique,
  period_start date,
  period_end date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_payouts_freelancer on public.payouts (freelancer_id);

alter table public.payouts enable row level security;
create policy payouts_select_own on public.payouts
  for select using (freelancer_id = auth.uid() or public.is_admin());

-- ───────────────────────── refunds ─────────────────────────

create type public.refund_status as enum ('requested', 'processing', 'completed', 'rejected');

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete restrict,
  order_id uuid not null references public.orders (id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  reason text not null check (char_length(reason) between 3 and 1000),
  status public.refund_status not null default 'requested',
  provider_ref text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_refunds_order on public.refunds (order_id);

alter table public.refunds enable row level security;
create policy refunds_select on public.refunds
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
    or public.is_admin()
  );

-- ───────────────────────── dispute evidence ─────────────────────────

create table public.dispute_evidence (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.disputes (id) on delete cascade,
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  file_path text not null,
  note text check (char_length(note) <= 2000),
  created_at timestamptz not null default now()
);

create index idx_dispute_evidence_dispute on public.dispute_evidence (dispute_id);

alter table public.dispute_evidence enable row level security;
create policy dispute_evidence_select on public.dispute_evidence
  for select using (
    exists (
      select 1 from public.disputes d
      join public.orders o on o.id = d.order_id
      where d.id = dispute_id
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
    or public.is_admin()
  );
create policy dispute_evidence_insert_own on public.dispute_evidence
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (
      select 1 from public.disputes d
      join public.orders o on o.id = d.order_id
      where d.id = dispute_id
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
  );

-- ───────────────────────── saved items ─────────────────────────

create table public.saved_gigs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  gig_id uuid not null references public.gigs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, gig_id)
);

alter table public.saved_gigs enable row level security;
create policy saved_gigs_own on public.saved_gigs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.saved_freelancers (
  user_id uuid not null references public.profiles (id) on delete cascade,
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, freelancer_id),
  constraint chk_not_self check (user_id <> freelancer_id)
);

alter table public.saved_freelancers enable row level security;
create policy saved_freelancers_own on public.saved_freelancers
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── reports (trust & safety queue) ─────────────────────────

create type public.report_status as enum ('open', 'reviewing', 'actioned', 'dismissed');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete restrict,
  entity_type text not null check (entity_type in ('gig', 'project', 'review', 'user', 'message')),
  entity_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 500),
  details text check (char_length(details) <= 2000),
  status public.report_status not null default 'open',
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index idx_reports_status on public.reports (status, created_at);
create index idx_reports_entity on public.reports (entity_type, entity_id);

alter table public.reports enable row level security;
create policy reports_insert_own on public.reports
  for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open');
create policy reports_select_own on public.reports
  for select using (reporter_id = auth.uid() or public.is_admin());
create policy reports_update_admin on public.reports
  for update using (public.is_admin()) with check (true);

-- ───────────────────────── shared triggers ─────────────────────────

do $$
declare
  t text;
begin
  foreach t in array array['gig_packages', 'payouts', 'refunds']
  loop
    execute format(
      'create trigger trg_%s_updated_at before update on public.%I
       for each row execute function public.set_updated_at();', t, t
    );
  end loop;
end;
$$;
