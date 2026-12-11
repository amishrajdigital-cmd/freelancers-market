-- freelancers-market — Row Level Security policies
-- Defense-in-depth: the Express API holds the service-role key (bypasses RLS),
-- but policies protect direct anon/authenticated access to the Supabase client.

-- helper: admin check (security definer to avoid RLS recursion on profiles)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- ───────────────────────── profiles ─────────────────────────

alter table public.profiles enable row level security;

create policy profiles_select on public.profiles
  for select using (true);

create policy profiles_update_own on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid());

create policy profiles_update_admin on public.profiles
  for update using (public.is_admin())
  with check (true);

-- inserts happen via the on_auth_user_created trigger (security definer)

-- ───────────────────────── taxonomy ─────────────────────────

alter table public.categories enable row level security;
create policy categories_select on public.categories for select using (true);

alter table public.skills enable row level security;
create policy skills_select on public.skills for select using (true);

alter table public.freelancer_skills enable row level security;
create policy freelancer_skills_select on public.freelancer_skills for select using (true);
create policy freelancer_skills_write_own on public.freelancer_skills
  for all using (freelancer_id = auth.uid())
  with check (freelancer_id = auth.uid());

-- ───────────────────────── gigs ─────────────────────────

alter table public.gigs enable row level security;

create policy gigs_select on public.gigs
  for select using (
    status = 'active'
    or freelancer_id = auth.uid()
    or public.is_admin()
  );

create policy gigs_insert_own on public.gigs
  for insert with check (
    freelancer_id = auth.uid()
    and status in ('draft', 'active')
  );

create policy gigs_update_own on public.gigs
  for update using (freelancer_id = auth.uid())
  with check (freelancer_id = auth.uid());

create policy gigs_admin_all on public.gigs
  for all using (public.is_admin()) with check (true);

-- ───────────────────────── projects ─────────────────────────

alter table public.projects enable row level security;

create policy projects_select on public.projects
  for select using (
    client_id = auth.uid()
    or public.is_admin()
    or status = 'open'
  );

create policy projects_insert_own on public.projects
  for insert with check (client_id = auth.uid());

create policy projects_update_own on public.projects
  for update using (client_id = auth.uid())
  with check (client_id = auth.uid());

-- ───────────────────────── proposals ─────────────────────────

alter table public.proposals enable row level security;

create policy proposals_select on public.proposals
  for select using (
    freelancer_id = auth.uid()
    or exists (
      select 1 from public.projects pr
      where pr.id = project_id and pr.client_id = auth.uid()
    )
    or public.is_admin()
  );

create policy proposals_insert_own on public.proposals
  for insert with check (freelancer_id = auth.uid() and status = 'pending');

create policy proposals_update on public.proposals
  for update using (
    freelancer_id = auth.uid()
    or exists (
      select 1 from public.projects pr
      where pr.id = project_id and pr.client_id = auth.uid()
    )
    or public.is_admin()
  )
  with check (true);

-- ───────────────────────── orders & financial data ─────────────────────────
-- Writes (create, transition, refund) go through the API with the service-role
-- key, so only read policies are exposed to regular users.

alter table public.orders enable row level security;
create policy orders_select on public.orders
  for select using (
    client_id = auth.uid()
    or freelancer_id = auth.uid()
    or public.is_admin()
  );

alter table public.order_deliverables enable row level security;
create policy deliverables_select on public.order_deliverables
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
    or public.is_admin()
  );

alter table public.payments enable row level security;
create policy payments_select on public.payments
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
    or public.is_admin()
  );

alter table public.disputes enable row level security;
create policy disputes_select on public.disputes
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
    or public.is_admin()
  );

-- ───────────────────────── reviews ─────────────────────────

alter table public.reviews enable row level security;
create policy reviews_select on public.reviews for select using (true);
create policy reviews_insert_own on public.reviews
  for insert with check (author_id = auth.uid());

-- ───────────────────────── messaging ─────────────────────────

alter table public.conversations enable row level security;
create policy conversations_select on public.conversations
  for select using (
    exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = id and cp.user_id = auth.uid()
    )
  );

alter table public.conversation_participants enable row level security;
create policy participants_select on public.conversation_participants
  for select using (user_id = auth.uid());

alter table public.messages enable row level security;
create policy messages_select on public.messages
  for select using (
    exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = conversation_id and cp.user_id = auth.uid()
    )
  );
create policy messages_insert_own on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = conversation_id and cp.user_id = auth.uid()
    )
  );

-- ───────────────────────── notifications ─────────────────────────

alter table public.notifications enable row level security;
create policy notifications_select_own on public.notifications
  for select using (user_id = auth.uid());
create policy notifications_update_own on public.notifications
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ───────────────────────── audit logs ─────────────────────────

alter table public.audit_logs enable row level security;
create policy audit_logs_select_admin on public.audit_logs
  for select using (public.is_admin());
