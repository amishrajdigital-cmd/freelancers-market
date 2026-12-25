-- 0013 — Close direct-Supabase authorization gaps in existing RLS write paths.
-- API writes use service_role and continue through their existing RPC contracts.

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid() and status = 'active')
  with check (id = auth.uid() and status = 'active');

drop policy if exists projects_insert_own on public.projects;
create policy projects_insert_own on public.projects
  for insert to authenticated
  with check (
    client_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'client'
        and p.status = 'active'
    )
  );

drop policy if exists projects_update_own on public.projects;
create policy projects_update_own on public.projects
  for update to authenticated
  using (
    client_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'client'
        and p.status = 'active'
    )
  )
  with check (
    client_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'client'
        and p.status = 'active'
    )
  );

-- Project state and hiring handoff are owned by set_project_status() and
-- accept_proposal(); direct authenticated writes may only change project content.
revoke insert, update on table public.projects from authenticated;
grant insert (
  client_id, category_id, title, slug, description,
  budget_min_cents, budget_max_cents, deadline
) on table public.projects to authenticated;
grant update (
  category_id, title, description, deadline, budget_min_cents, budget_max_cents
) on table public.projects to authenticated;

drop policy if exists project_skills_write_own on public.project_skills;
create policy project_skills_write_own on public.project_skills
  for all to authenticated
  using (
    exists (
      select 1
      from public.projects p
      join public.profiles pr on pr.id = p.client_id
      where p.id = project_skills.project_id
        and p.client_id = auth.uid()
        and pr.role = 'client'
        and pr.status = 'active'
    )
  )
  with check (
    exists (
      select 1
      from public.projects p
      join public.profiles pr on pr.id = p.client_id
      where p.id = project_skills.project_id
        and p.client_id = auth.uid()
        and pr.role = 'client'
        and pr.status = 'active'
    )
  );

drop policy if exists proposals_insert_own on public.proposals;
create policy proposals_insert_own on public.proposals
  for insert to authenticated
  with check (
    freelancer_id = auth.uid()
    and status = 'pending'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'freelancer'
        and p.status = 'active'
    )
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.status = 'open'
    )
  );

drop policy if exists proposals_update_freelancer on public.proposals;
create policy proposals_update_freelancer on public.proposals
  for update to authenticated
  using (
    freelancer_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'freelancer'
        and p.status = 'active'
    )
  )
  with check (
    freelancer_id = auth.uid()
    and status in ('pending', 'withdrawn')
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'freelancer'
        and p.status = 'active'
    )
  );

drop policy if exists dispute_evidence_insert_own on public.dispute_evidence;
create policy dispute_evidence_insert_own on public.dispute_evidence
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'active'
    )
    and exists (
      select 1
      from public.disputes d
      join public.orders o on o.id = d.order_id
      where d.id = dispute_id
        and d.status in ('open', 'under_review')
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
  );
