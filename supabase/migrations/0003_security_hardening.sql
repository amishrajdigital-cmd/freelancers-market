-- freelancers-market — security hardening
-- Addresses review findings on 0002:
--   H1 users must not modify their own is_verified flag
--   H2 reviews restricted to participants of a completed order
--   H3 proposals UPDATE: freelancers cannot accept their own proposals;
--      protected fields (bid, cover letter, ownership) are not updatable
--      through the authenticated role
--   H4 gig avg_rating / review_count are not updatable through the
--      authenticated role (maintained only by the trigger / service role)
--   H5 role escalation prevention is verified by tests (trigger + default-deny)
--   H7 full RLS audit — see docs/TECHNICAL_RISKS.md § RLS audit

-- ───────────────────────── H5: role escalation ═════════════════════════
-- Bug fix: the 0001 trigger blocked ALL role changes, including the service
-- role, so the first admin could never be promoted. Role changes are now
-- allowed only for privileged actors (service_role / owner / superuser);
-- ordinary authenticated users still can never change a role.

create or replace function public.prevent_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if current_user in ('service_role', 'postgres', 'supabase_admin') then
      return new;
    end if;
    raise exception 'role changes must be performed by an administrator';
  end if;
  return new;
end;
$$;

-- the rating-maintenance trigger writes gig aggregate columns that are no
-- longer granted to authenticated; it must run with owner privileges
alter function public.refresh_gig_rating() security definer;
alter function public.refresh_gig_rating() set search_path = public;

-- ───────────────────────── H1: protect profiles.is_verified ─────────────────────────
-- Table-level UPDATE is replaced by column-level grants: an authenticated user
-- can edit their own profile fields but never is_verified (or role/audit
-- columns). Admin/verification changes go through the API (service_role).

revoke update on table public.profiles from authenticated;
grant update (full_name, headline, bio, avatar_url, country, hourly_rate_cents)
  on table public.profiles to authenticated;

-- ───────────────────────── H2: reviews only after a completed order ─────────────────────────

drop policy if exists reviews_insert_own on public.reviews;
create policy reviews_insert_participants on public.reviews
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.status = 'completed'
        and (o.client_id = auth.uid() or o.freelancer_id = auth.uid())
    )
  );

-- ───────────────────────── H3: proposals update hardening ─────────────────────────
-- Freelancers may only move their own proposal between pending ↔ withdrawn.
-- The client may only accept or reject. Neither can set 'accepted' except the
-- client; protected columns are not granted to authenticated at all.

drop policy if exists proposals_update on public.proposals;

create policy proposals_update_freelancer on public.proposals
  for update to authenticated
  using (freelancer_id = auth.uid())
  with check (
    freelancer_id = auth.uid()
    and status in ('pending', 'withdrawn')
  );

create policy proposals_update_client on public.proposals
  for update to authenticated
  using (
    exists (
      select 1 from public.projects pr
      where pr.id = project_id and pr.client_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.projects pr
      where pr.id = project_id and pr.client_id = auth.uid()
    )
    and status in ('accepted', 'rejected')
  );

revoke update on table public.proposals from authenticated;
grant update (status) on table public.proposals to authenticated;

-- ───────────────────────── H4: protect gig aggregates ─────────────────────────
-- avg_rating / review_count are maintained exclusively by trg_reviews_rating
-- (and the service role). Owners edit listing fields only.

revoke update on table public.gigs from authenticated;
grant update (category_id, title, slug, description, price_cents, delivery_days,
              revisions, cover_image_path, status)
  on table public.gigs to authenticated;

-- ───────────────────────── H7: least-privilege notification edits ─────────────────────────
-- Users may only mark their own notifications read, not rewrite type/payload.

revoke update on table public.notifications from authenticated;
grant update (read_at) on table public.notifications to authenticated;
