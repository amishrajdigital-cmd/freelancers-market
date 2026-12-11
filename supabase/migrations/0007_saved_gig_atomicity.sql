-- 0007 — Atomic, race-safe gig saving
--
-- Remediation of Phase 4 audit findings F-03 (saveGig TOCTOU). The API previously
-- checked gig status with one query and upserted saved_gigs with a second query,
-- leaving a window in which a concurrent pause/removal could produce a saved row
-- pointing at a non-active gig.
--
-- save_gig() performs the status check and the insert in a single statement.
-- The FOR SHARE lock on the gig row conflicts with the FOR UPDATE lock taken by
-- set_gig_status(): if a status change commits while a save is waiting, the
-- insert's WHERE clause is re-evaluated against the committed row version, so a
-- gig that became inactive is never newly saved. Save remains idempotent: saving
-- an already-saved gig is a no-op regardless of its current status.
--
-- Follows the established privileged-RPC pattern from 0006: SECURITY DEFINER,
-- empty search_path with fully qualified object references, EXECUTE revoked from
-- PUBLIC/anon/authenticated and granted to service_role only. The service-role
-- key bypasses RLS, so authorization remains the API's responsibility: the route
-- requires an authenticated user, and p_user_id is the API-verified JWT subject,
-- never a client-supplied value.

create or replace function public.save_gig(p_user_id uuid, p_gig_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.saved_gigs sg
    where sg.user_id = p_user_id and sg.gig_id = p_gig_id
  ) then
    return;
  end if;

  insert into public.saved_gigs (user_id, gig_id)
  select p_user_id, g.id
  from public.gigs g
  where g.id = p_gig_id
    and g.status = 'active'
    and exists (
      select 1 from public.profiles pr
      where pr.id = p_user_id and pr.status = 'active'
    )
  for share of g
  on conflict (user_id, gig_id) do nothing;

  if not found then
    if exists (
      select 1 from public.saved_gigs sg
      where sg.user_id = p_user_id and sg.gig_id = p_gig_id
    ) then
      return;
    end if;
    raise exception 'GIG_NOT_FOUND: gig does not exist or is not active';
  end if;
end;
$$;

revoke execute on function public.save_gig(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.save_gig(uuid, uuid) to service_role;
