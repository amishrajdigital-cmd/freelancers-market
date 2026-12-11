-- 0009 — Project marketplace: privileged RPCs, hiring handoff, saved freelancers
--
-- Phase 5. The projects/proposals/saved_freelancers tables and their RLS exist
-- since 0001/0002/0004; this migration adds the API surface, mirroring the
-- privileged-RPC pattern of 0006/0007 (SECURITY DEFINER only where justified,
-- empty search_path with fully qualified references, EXECUTE revoked from
-- PUBLIC/anon/authenticated and granted to service_role only, ownership and
-- state validated inside each function, atomic multi-row writes).
--
-- New objects:
--   projects.hired_freelancer_id / hired_at   — set atomically by accept_proposal
--   project_skills                            — project ↔ skill tags (max 10)
--   uq_proposals_accepted_per_project         — at most one accepted proposal
--   search_projects(p_query, ...)             — SECURITY INVOKER, open projects only
--   create_project / update_project / set_project_status / submit_proposal /
--   withdraw_proposal / accept_proposal / reject_proposal / save_freelancer
--
-- Error codes (contract for the API's mapProjectRpcError): PROJECT_NOT_FOUND,
-- FORBIDDEN, CONCURRENT_UPDATE, PROJECT_NOT_OPEN, PROPOSAL_EXISTS, VALIDATION.

-- ───────────────────────── schema changes ─────────────────────────

alter table public.projects
  add column hired_freelancer_id uuid references public.profiles (id) on delete set null,
  add column hired_at timestamptz;

create index idx_projects_hired on public.projects (hired_freelancer_id);

create table public.project_skills (
  project_id uuid not null references public.projects (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  primary key (project_id, skill_id)
);

alter table public.project_skills enable row level security;

create policy project_skills_select on public.project_skills
  for select using (true);

create policy project_skills_write_own on public.project_skills
  for all using (
    exists (
      select 1 from public.projects p
      where p.id = project_skills.project_id and p.client_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = project_skills.project_id and p.client_id = auth.uid()
    )
  );

create index idx_project_skills_skill on public.project_skills (skill_id);
create index idx_projects_open_created on public.projects (created_at desc) where status = 'open';

create unique index uq_proposals_accepted_per_project
  on public.proposals (project_id) where status = 'accepted';

-- Hiring handoff hardening: acceptance must go through accept_proposal(), which
-- atomically marks the proposal accepted, rejects siblings and moves the project
-- to in_progress with hired_freelancer_id. A direct client-side UPDATE could set
-- a proposal to 'accepted' without any of that handoff, so the client update
-- policy is removed. Freelancers keep pending ↔ withdrawn via RLS.
drop policy if exists proposals_update_client on public.proposals;

-- ───────────────────────── create_project ─────────────────────────

create or replace function public.create_project(p_owner uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_slug_base text;
  v_slug text;
  v_attempt integer := 0;
  v_status public.project_status;
  v_category_id uuid;
  v_skill_ids uuid[];
  v_project public.projects;
begin
  select * into v_profile from public.profiles where id = p_owner;
  if v_profile is null
    or v_profile.role <> 'client'
    or v_profile.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_status := coalesce(nullif(p_payload ->> 'status', ''), 'open')::public.project_status;
  if v_status not in ('open', 'closed') then
    raise exception 'VALIDATION: invalid initial status' using errcode = '22000';
  end if;

  v_category_id := nullif(p_payload ->> 'category_id', '')::uuid;
  if v_category_id is not null and not exists (
    select 1 from public.categories c where c.id = v_category_id
  ) then
    raise exception 'VALIDATION: unknown category' using errcode = '22000';
  end if;

  v_skill_ids := coalesce(
    (select array_agg(value::uuid) from jsonb_array_elements_text(coalesce(p_payload -> 'skill_ids', '[]'::jsonb))),
    array[]::uuid[]
  );
  if array_length(v_skill_ids, 1) > 10 then
    raise exception 'VALIDATION: max 10 skills' using errcode = '22000';
  end if;
  if exists (
    select 1 from unnest(v_skill_ids) s(id)
    where not exists (select 1 from public.skills sk where sk.id = s.id)
  ) then
    raise exception 'VALIDATION: unknown skill' using errcode = '22000';
  end if;

  v_slug_base := regexp_replace(lower(coalesce(p_payload ->> 'title', 'project')), '[^a-z0-9]+', '-', 'g');
  v_slug_base := btrim(v_slug_base, '-');
  if v_slug_base = '' or v_slug_base is null then
    v_slug_base := 'project';
  end if;
  v_slug := v_slug_base;
  while v_attempt < 50 loop
    begin
      insert into public.projects (
        client_id, category_id, title, slug, description,
        budget_min_cents, budget_max_cents, deadline, status
      ) values (
        p_owner,
        v_category_id,
        p_payload ->> 'title',
        v_slug,
        p_payload ->> 'description',
        (p_payload ->> 'budget_min_cents')::integer,
        (p_payload ->> 'budget_max_cents')::integer,
        nullif(p_payload ->> 'deadline', '')::date,
        v_status
      ) returning * into v_project;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      v_slug := v_slug_base || '-' || (v_attempt + 1)::text;
    end;
  end loop;
  if v_project is null then
    raise exception 'VALIDATION: could not derive a unique slug' using errcode = '22000';
  end if;

  if array_length(v_skill_ids, 1) > 0 then
    insert into public.project_skills (project_id, skill_id)
    select v_project.id, s.id from unnest(v_skill_ids) s(id);
  end if;

  return jsonb_build_object(
    'id', v_project.id,
    'slug', v_project.slug,
    'status', v_project.status,
    'budget_min_cents', v_project.budget_min_cents,
    'budget_max_cents', v_project.budget_max_cents
  );
end;
$$;

-- ───────────────────────── update_project ─────────────────────────

create or replace function public.update_project(
  p_owner uuid,
  p_project_id uuid,
  p_fields jsonb,
  p_skill_ids uuid[],
  p_expected_updated_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_key text;
  v_value text;
  v_category_id uuid;
  v_deadline date;
  v_budget_min integer;
  v_budget_max integer;
begin
  select * into v_project from public.projects
  where id = p_project_id for update;
  if v_project is null or v_project.client_id <> p_owner then
    raise exception 'PROJECT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_project.status = 'in_progress' then
    raise exception 'VALIDATION: hired projects are locked' using errcode = '22000';
  end if;
  if p_expected_updated_at is not null
    and v_project.updated_at <> p_expected_updated_at then
    raise exception 'CONCURRENT_UPDATE' using errcode = '40001';
  end if;

  if p_fields is not null then
    for v_key, v_value in
      select key, value #>> '{}' from jsonb_each(p_fields)
    loop
      case v_key
        when 'title' then
          if char_length(v_value) < 8 or char_length(v_value) > 120 then
            raise exception 'VALIDATION: title must be 8-120 characters' using errcode = '22000';
          end if;
          update public.projects set title = v_value where id = v_project.id;
        when 'description' then
          if char_length(v_value) < 50 or char_length(v_value) > 10000 then
            raise exception 'VALIDATION: description must be 50-10000 characters' using errcode = '22000';
          end if;
          update public.projects set description = v_value where id = v_project.id;
        when 'category_id' then
          v_category_id := nullif(v_value, '')::uuid;
          if v_category_id is not null and not exists (
            select 1 from public.categories c where c.id = v_category_id
          ) then
            raise exception 'VALIDATION: unknown category' using errcode = '22000';
          end if;
          update public.projects set category_id = v_category_id where id = v_project.id;
        when 'deadline' then
          v_deadline := nullif(v_value, '')::date;
          update public.projects set deadline = v_deadline where id = v_project.id;
        when 'budget_min_cents' then
          v_budget_min := nullif(v_value, '')::integer;
          if v_budget_min is not null and v_budget_min < 0 then
            raise exception 'VALIDATION: budget minimum cannot be negative' using errcode = '22000';
          end if;
          update public.projects set budget_min_cents = v_budget_min where id = v_project.id;
        when 'budget_max_cents' then
          v_budget_max := nullif(v_value, '')::integer;
          if v_budget_max is not null and v_budget_max < 0 then
            raise exception 'VALIDATION: budget maximum cannot be negative' using errcode = '22000';
          end if;
          update public.projects set budget_max_cents = v_budget_max where id = v_project.id;
        else
          raise exception 'VALIDATION: field % is not editable', v_key using errcode = '22000';
      end case;
    end loop;
  end if;

  if (select
        coalesce((select budget_min_cents from public.projects where id = v_project.id), 0)
        > coalesce((select budget_max_cents from public.projects where id = v_project.id), 2147483647)
      ) then
    raise exception 'VALIDATION: budget range is inverted' using errcode = '22000';
  end if;

  if p_skill_ids is not null then
    if array_length(p_skill_ids, 1) > 10 then
      raise exception 'VALIDATION: max 10 skills' using errcode = '22000';
    end if;
    if exists (
      select 1 from unnest(p_skill_ids) s(id)
      where not exists (select 1 from public.skills sk where sk.id = s.id)
    ) then
      raise exception 'VALIDATION: unknown skill' using errcode = '22000';
    end if;
    delete from public.project_skills where project_id = v_project.id;
    if array_length(p_skill_ids, 1) > 0 then
      insert into public.project_skills (project_id, skill_id)
      select v_project.id, s.id from unnest(p_skill_ids) s(id);
    end if;
  end if;

  update public.projects set updated_at = now() where id = v_project.id;
end;
$$;

-- ───────────────────────── set_project_status ─────────────────────────

create or replace function public.set_project_status(
  p_owner uuid,
  p_project_id uuid,
  p_new text,
  p_expected_updated_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  if p_new not in ('open', 'closed', 'cancelled') then
    raise exception 'VALIDATION: invalid status' using errcode = '22000';
  end if;

  select * into v_project from public.projects
  where id = p_project_id for update;
  if v_project is null or v_project.client_id <> p_owner then
    raise exception 'PROJECT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if p_expected_updated_at is not null
    and v_project.updated_at <> p_expected_updated_at then
    raise exception 'CONCURRENT_UPDATE' using errcode = '40001';
  end if;

  if not (
    (v_project.status = 'open' and p_new in ('closed', 'cancelled'))
    or (v_project.status = 'closed' and p_new = 'open')
    or (v_project.status = 'in_progress' and p_new in ('closed', 'cancelled'))
  ) then
    raise exception 'VALIDATION: transition % -> % is not allowed', v_project.status, p_new
      using errcode = '22000';
  end if;

  update public.projects
  set status = p_new::public.project_status, updated_at = now()
  where id = v_project.id;
end;
$$;

-- ───────────────────────── submit_proposal ─────────────────────────

create or replace function public.submit_proposal(
  p_freelancer uuid,
  p_project_id uuid,
  p_cover_letter text,
  p_bid_cents integer,
  p_delivery_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_project public.projects;
  v_existing public.proposals;
  v_proposal public.proposals;
begin
  select * into v_profile from public.profiles where id = p_freelancer;
  if v_profile is null
    or v_profile.role <> 'freelancer'
    or v_profile.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_project from public.projects where id = p_project_id;
  if v_project is null then
    raise exception 'PROJECT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_project.client_id = p_freelancer then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_project.status <> 'open' then
    raise exception 'PROJECT_NOT_OPEN' using errcode = '22000';
  end if;

  select * into v_existing from public.proposals
  where project_id = p_project_id and freelancer_id = p_freelancer;
  if v_existing is not null and v_existing.status <> 'withdrawn' then
    raise exception 'PROPOSAL_EXISTS' using errcode = '22000';
  end if;

  if v_existing is null then
    insert into public.proposals (
      project_id, freelancer_id, cover_letter, bid_cents, delivery_days, status
    ) values (
      p_project_id, p_freelancer, p_cover_letter, p_bid_cents, p_delivery_days, 'pending'
    ) returning * into v_proposal;
  else
    update public.proposals
    set cover_letter = p_cover_letter,
        bid_cents = p_bid_cents,
        delivery_days = p_delivery_days,
        status = 'pending',
        updated_at = now()
    where id = v_existing.id
    returning * into v_proposal;
  end if;

  return jsonb_build_object(
    'id', v_proposal.id,
    'project_id', v_proposal.project_id,
    'status', v_proposal.status
  );
end;
$$;

-- ───────────────────────── withdraw_proposal ─────────────────────────

create or replace function public.withdraw_proposal(p_freelancer uuid, p_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proposal public.proposals;
begin
  select * into v_proposal from public.proposals
  where id = p_proposal_id for update;
  if v_proposal is null or v_proposal.freelancer_id <> p_freelancer then
    raise exception 'PROPOSAL_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_proposal.status <> 'pending' then
    raise exception 'VALIDATION: only pending proposals can be withdrawn' using errcode = '22000';
  end if;
  update public.proposals set status = 'withdrawn', updated_at = now()
  where id = v_proposal.id;
end;
$$;

-- ───────────────────────── accept_proposal ─────────────────────────

create or replace function public.accept_proposal(
  p_client uuid,
  p_proposal_id uuid,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proposal public.proposals;
  v_project public.projects;
begin
  select * into v_proposal from public.proposals
  where id = p_proposal_id for update;
  if v_proposal is null then
    raise exception 'PROPOSAL_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_project from public.projects
  where id = v_proposal.project_id for update;
  if v_project is null or v_project.client_id <> p_client then
    raise exception 'PROJECT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_proposal.status <> 'pending' then
    raise exception 'VALIDATION: only pending proposals can be accepted' using errcode = '22000';
  end if;
  if v_project.status <> 'open' then
    raise exception 'PROJECT_NOT_OPEN' using errcode = '22000';
  end if;
  if p_expected_updated_at is not null
    and v_project.updated_at <> p_expected_updated_at then
    raise exception 'CONCURRENT_UPDATE' using errcode = '40001';
  end if;

  update public.proposals set status = 'accepted', updated_at = now()
  where id = v_proposal.id;
  update public.proposals set status = 'rejected', updated_at = now()
  where project_id = v_project.id
    and id <> v_proposal.id
    and status = 'pending';
  update public.projects
  set status = 'in_progress',
      hired_freelancer_id = v_proposal.freelancer_id,
      hired_at = now(),
      updated_at = now()
  where id = v_project.id;

  return jsonb_build_object(
    'project_id', v_project.id,
    'proposal_id', v_proposal.id,
    'freelancer_id', v_proposal.freelancer_id,
    'bid_cents', v_proposal.bid_cents,
    'delivery_days', v_proposal.delivery_days,
    'status', 'accepted'
  );
end;
$$;

-- ───────────────────────── reject_proposal ─────────────────────────

create or replace function public.reject_proposal(p_client uuid, p_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proposal public.proposals;
begin
  select * into v_proposal from public.proposals
  where id = p_proposal_id for update;
  if v_proposal is null then
    raise exception 'PROPOSAL_NOT_FOUND' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.projects p
    where p.id = v_proposal.project_id and p.client_id = p_client
  ) then
    raise exception 'PROJECT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_proposal.status <> 'pending' then
    raise exception 'VALIDATION: only pending proposals can be rejected' using errcode = '22000';
  end if;
  update public.proposals set status = 'rejected', updated_at = now()
  where id = v_proposal.id;
end;
$$;

-- ───────────────────────── search_projects ─────────────────────────

create or replace function public.search_projects(
  p_query text,
  p_category_slug text,
  p_skill_slug text,
  p_min_budget_cents integer,
  p_max_budget_cents integer,
  p_sort text,
  p_page integer,
  p_page_size integer
)
returns table (
  o_id uuid,
  o_slug text,
  o_title text,
  o_description text,
  o_budget_min_cents integer,
  o_budget_max_cents integer,
  o_deadline date,
  o_created_at timestamptz,
  o_client_id uuid,
  o_client_name text,
  o_client_verified boolean,
  o_skill_names jsonb,
  o_total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_order text;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 24), 1), 48);
begin
  v_order := case p_sort
    when 'budget_asc' then 'm.budget_min_cents asc nulls last, m.created_at desc'
    when 'budget_desc' then 'm.budget_max_cents desc nulls last, m.created_at desc'
    when 'newest' then 'm.created_at desc'
    else 'm.rank desc nulls last, m.created_at desc'
  end;

  return query execute
    $sql$
      select m.id as o_id, m.slug as o_slug, m.title as o_title,
             m.description as o_description,
             m.budget_min_cents as o_budget_min_cents,
             m.budget_max_cents as o_budget_max_cents,
             m.deadline as o_deadline, m.created_at as o_created_at,
             m.client_id as o_client_id, m.client_name as o_client_name,
             m.client_verified as o_client_verified,
             m.skill_names as o_skill_names,
             m.total_count as o_total_count
      from (
        select p.id, p.slug, p.title, p.description,
               p.budget_min_cents, p.budget_max_cents, p.deadline, p.created_at,
               pr.id as client_id, pr.full_name as client_name,
               pr.is_verified as client_verified,
               (select coalesce(jsonb_agg(jsonb_build_object('id', sk.id, 'name', sk.name) order by sk.name), '[]'::jsonb)
                  from public.project_skills psk
                  join public.skills sk on sk.id = psk.skill_id
                 where psk.project_id = p.id) as skill_names,
               count(*) over () as total_count,
               ts_rank(
                 to_tsvector('english', p.title || ' ' || p.description),
                 plainto_tsquery('english', $1)
               ) as rank
        from public.projects p
        join public.profiles pr on pr.id = p.client_id
        where p.status = 'open'
          and ($1 is null or to_tsvector('english', p.title || ' ' || p.description)
                 @@ plainto_tsquery('english', $1))
          and ($2 is null or p.category_id = (
                 select c.id from public.categories c where c.slug = $2))
          and ($3 is null or exists (
                 select 1 from public.project_skills psk
                 join public.skills sk on sk.id = psk.skill_id
                 where psk.project_id = p.id and sk.slug = $3))
          and ($4 is null or p.budget_max_cents >= $4)
          and ($5 is null or p.budget_min_cents <= $5)
      ) m
    $sql$
    || ' order by ' || v_order || ' limit $6 offset $7'
    using p_query, p_category_slug, p_skill_slug, p_min_budget_cents,
          p_max_budget_cents, v_page_size, (v_page - 1) * v_page_size;
end;
$$;

-- ───────────────────────── save_freelancer ─────────────────────────

create or replace function public.save_freelancer(p_user_id uuid, p_freelancer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id = p_freelancer_id then
    raise exception 'VALIDATION: cannot save yourself' using errcode = '22000';
  end if;

  if exists (
    select 1 from public.saved_freelancers sf
    where sf.user_id = p_user_id and sf.freelancer_id = p_freelancer_id
  ) then
    return;
  end if;

  insert into public.saved_freelancers (user_id, freelancer_id)
  select p_user_id, pr.id
  from public.profiles pr
  where pr.id = p_freelancer_id
    and pr.role = 'freelancer'
    and pr.status = 'active'
  on conflict (user_id, freelancer_id) do nothing;

  if not found then
    raise exception 'FREELANCER_NOT_FOUND' using errcode = 'P0002';
  end if;
end;
$$;

-- ───────────────────────── EXECUTE grants ─────────────────────────

revoke execute on function public.create_project(uuid, jsonb)
  from public, anon, authenticated;
revoke execute on function public.update_project(uuid, uuid, jsonb, uuid[], timestamptz)
  from public, anon, authenticated;
revoke execute on function public.set_project_status(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
revoke execute on function public.submit_proposal(uuid, uuid, text, integer, integer)
  from public, anon, authenticated;
revoke execute on function public.withdraw_proposal(uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.accept_proposal(uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke execute on function public.reject_proposal(uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.save_freelancer(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.create_project(uuid, jsonb) to service_role;
grant execute on function public.update_project(uuid, uuid, jsonb, uuid[], timestamptz) to service_role;
grant execute on function public.set_project_status(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.submit_proposal(uuid, uuid, text, integer, integer) to service_role;
grant execute on function public.withdraw_proposal(uuid, uuid) to service_role;
grant execute on function public.accept_proposal(uuid, uuid, timestamptz) to service_role;
grant execute on function public.reject_proposal(uuid, uuid) to service_role;
grant execute on function public.save_freelancer(uuid, uuid) to service_role;
