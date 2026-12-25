create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.status = 'active'
  );
$$;

drop policy if exists proposals_update_freelancer on public.proposals;
create policy proposals_update_freelancer on public.proposals
  for update to authenticated
  using (
    freelancer_id = auth.uid()
    and status in ('pending', 'withdrawn')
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

create or replace function public.admin_update_user(
  p_admin uuid,
  p_user uuid,
  p_role text,
  p_status text,
  p_is_verified boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin public.profiles;
  v_target public.profiles;
  v_updated public.profiles;
  v_audit_id uuid;
begin
  -- Serialize admin role/status changes before checking the final-admin invariant.
  perform pg_catalog.pg_advisory_xact_lock(610971154001::bigint);

  select * into v_admin from public.profiles where id = p_admin;
  if v_admin is null or v_admin.role <> 'admin' or v_admin.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_role is null and p_status is null and p_is_verified is null then
    raise exception 'VALIDATION: provide at least one field to update' using errcode = '22000';
  end if;
  if p_role is not null and p_role not in ('client', 'freelancer', 'admin') then
    raise exception 'VALIDATION: unknown role' using errcode = '22000';
  end if;
  if p_status is not null and p_status not in ('active', 'suspended', 'deactivated') then
    raise exception 'VALIDATION: unknown account status' using errcode = '22000';
  end if;

  select * into v_target from public.profiles
  where id = p_user for update;
  if v_target is null then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_user = p_admin
    and ((p_role is not null and p_role <> 'admin')
      or (p_status is not null and p_status <> 'active')) then
    raise exception 'FORBIDDEN: admins cannot demote or deactivate themselves'
      using errcode = '42501';
  end if;

  if v_target.role = 'admin'
    and ((p_role is not null and p_role <> 'admin')
      or (p_status is not null and p_status <> 'active')) then
    if not exists (
      select 1 from public.profiles other
      where other.role = 'admin' and other.status = 'active' and other.id <> p_user
    ) then
      raise exception 'LAST_ADMIN: cannot remove the last active admin'
        using errcode = '23514';
    end if;
  end if;

  update public.profiles set
    role = coalesce(p_role::public.user_role, v_target.role),
    status = coalesce(p_status, v_target.status),
    is_verified = coalesce(p_is_verified, v_target.is_verified),
    updated_at = now()
  where id = v_target.id
  returning * into v_updated;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    p_admin,
    'admin.user_updated',
    'profiles',
    v_updated.id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'role', v_target.role,
        'status', v_target.status,
        'is_verified', v_target.is_verified
      ),
      'after', jsonb_build_object(
        'role', v_updated.role,
        'status', v_updated.status,
        'is_verified', v_updated.is_verified
      )
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'id', v_updated.id,
    'role', v_updated.role,
    'status', v_updated.status,
    'is_verified', v_updated.is_verified,
    'full_name', v_updated.full_name,
    'updated_at', v_updated.updated_at,
    'audit_id', v_audit_id
  );
end;
$$;

revoke execute on function public.admin_update_user(uuid, uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_update_user(uuid, uuid, text, text, boolean)
  to service_role;
