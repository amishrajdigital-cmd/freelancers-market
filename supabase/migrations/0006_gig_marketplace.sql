-- freelancers-market — gig marketplace (Phase 4)
-- Additive only: no table, policy or function from migrations 0001-0005 is modified.
--
-- Security posture:
-- - The service-role key bypasses RLS; every write path below is invoked by the
--   Express API after its own authentication / role / status / ownership checks.
--   The in-function guards (p_owner, role, status) are tamper-resistance, not
--   caller authentication.
-- - All four privileged functions are SECURITY DEFINER with `set search_path = ''`
--   and fully qualified object references (pg_catalog functions and operators are
--   implicitly searched first and cannot be shadowed by non-superusers; relations
--   are always schema-qualified so pg_temp cannot shadow them).
-- - EXECUTE is revoked from public/anon/authenticated and granted to service_role.
-- - CREATE on schema public is revoked from PUBLIC, anon and authenticated so no
--   session can introduce trojan objects into the schema (idempotent REVOKEs).

-- ───────────────────────── gig ↔ skills ─────────────────────────

create table public.gig_skills (
  gig_id uuid not null references public.gigs (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  primary key (gig_id, skill_id)
);

alter table public.gig_skills enable row level security;

create policy gig_skills_select on public.gig_skills
  for select using (true);

create policy gig_skills_write_own on public.gig_skills
  for all
  using (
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

create index idx_gig_skills_skill on public.gig_skills (skill_id);

-- ───────────────────────── listing sort indexes ─────────────────────────
-- Partial: every public listing query filters status = 'active'.
-- Rating index matches `order by avg_rating desc nulls last, review_count desc`
-- exactly (DESC defaults to NULLS FIRST in PostgreSQL, hence the explicit clause).

create index idx_gigs_active_created on public.gigs (created_at desc)
  where status = 'active';
create index idx_gigs_active_price on public.gigs (price_cents)
  where status = 'active';
create index idx_gigs_active_rating on public.gigs
  (avg_rating desc nulls last, review_count desc)
  where status = 'active';
create index idx_saved_gigs_user on public.saved_gigs (user_id, created_at desc);

-- ───────────────────────── schema hardening ─────────────────────────

revoke create on schema public from public;
revoke create on schema public from anon;
revoke create on schema public from authenticated;

-- Trigger functions: invocation via DML does not require the calling user to hold
-- EXECUTE, so revoking here does not affect trigger behaviour (proven by tests).
revoke execute on function public.refresh_gig_rating() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ───────────────────────── privileged RPCs ─────────────────────────
-- Error contract (message codes mapped to HTTP by the API):
--   GIG_NOT_FOUND (P0002), FORBIDDEN (42501), CONCURRENT_UPDATE (40001),
--   INVALID_TRANSITION / NO_PACKAGES (P0001), VALIDATION (22000).
--   Note: P0004 is ASSERT_FAILURE, which OTHERS handlers do not catch — never
--   use it for application errors.

create or replace function public.create_gig(
  p_owner uuid,
  p_payload jsonb
)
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
  v_status public.gig_status;
  v_category_id uuid;
  v_cover text;
  v_packages jsonb;
  v_basic_price integer;
  v_skill_ids uuid[];
  v_gig public.gigs;
begin
  select * into v_profile from public.profiles where id = p_owner;
  if v_profile is null
    or v_profile.role <> 'freelancer'
    or v_profile.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_status := coalesce(nullif(p_payload ->> 'status', ''), 'draft')::public.gig_status;
  if v_status not in ('draft', 'active') then
    raise exception 'VALIDATION: invalid initial status' using errcode = '22000';
  end if;

  v_category_id := nullif(p_payload ->> 'category_id', '')::uuid;
  if v_category_id is not null and not exists (
    select 1 from public.categories c where c.id = v_category_id
  ) then
    raise exception 'VALIDATION: unknown category' using errcode = '22000';
  end if;

  v_cover := nullif(p_payload ->> 'cover_image_path', '');

  v_packages := p_payload -> 'packages';
  if v_packages is null or jsonb_typeof(v_packages) <> 'array'
    or jsonb_array_length(v_packages) = 0
    or jsonb_array_length(v_packages) > 3 then
    raise exception 'VALIDATION: 1-3 packages required' using errcode = '22000';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_packages) pkg
    where pkg ->> 'tier' = 'basic'
  ) then
    raise exception 'VALIDATION: basic package required' using errcode = '22000';
  end if;
  if (select count(distinct pkg ->> 'tier') from jsonb_array_elements(v_packages) pkg)
    <> jsonb_array_length(v_packages) then
    raise exception 'VALIDATION: duplicate package tiers' using errcode = '22000';
  end if;
  select (pkg ->> 'price_cents')::integer into v_basic_price
  from jsonb_array_elements(v_packages) pkg
  where pkg ->> 'tier' = 'basic';
  if v_basic_price is null or v_basic_price <= 0 then
    raise exception 'VALIDATION: basic package price required' using errcode = '22000';
  end if;

  if p_payload -> 'skill_ids' is not null then
    v_skill_ids := (
      select array_agg(s.value::uuid)
      from jsonb_array_elements_text(p_payload -> 'skill_ids') s(value)
    );
    if array_length(v_skill_ids, 1) > 10 then
      raise exception 'VALIDATION: at most 10 skills' using errcode = '22000';
    end if;
    if exists (
      select 1 from unnest(v_skill_ids) sid
      where not exists (select 1 from public.skills sk where sk.id = sid)
    ) then
      raise exception 'VALIDATION: unknown skill' using errcode = '22000';
    end if;
  end if;

  v_slug_base := left(
    trim(regexp_replace(lower(p_payload ->> 'title'), '[^a-z0-9]+', '-', 'g'), '-'),
    100
  );
  if v_slug_base = '' then
    raise exception 'VALIDATION: title required' using errcode = '22000';
  end if;
  loop
    v_attempt := v_attempt + 1;
    v_slug := case when v_attempt = 1 then v_slug_base
              else v_slug_base || '-' || v_attempt::text end;
    exit when not exists (
      select 1 from public.gigs g where g.slug = v_slug
    );
    if v_attempt > 50 then
      raise exception 'VALIDATION: could not derive unique slug'
        using errcode = '22000';
    end if;
  end loop;

  insert into public.gigs (
    freelancer_id, category_id, title, slug, description, price_cents,
    delivery_days, revisions, cover_image_path, status
  ) values (
    p_owner,
    v_category_id,
    p_payload ->> 'title',
    v_slug,
    p_payload ->> 'description',
    v_basic_price,
    coalesce((p_payload ->> 'delivery_days')::integer, 7),
    coalesce((p_payload ->> 'revisions')::integer, 1),
    v_cover,
    v_status
  )
  returning * into v_gig;

  insert into public.gig_packages (
    gig_id, tier, name, description, price_cents, delivery_days, revisions, features
  )
  select
    v_gig.id,
    (pkg ->> 'tier')::text,
    pkg ->> 'name',
    pkg ->> 'description',
    (pkg ->> 'price_cents')::integer,
    (pkg ->> 'delivery_days')::integer,
    coalesce((pkg ->> 'revisions')::integer, 1),
    (
      select coalesce(array_agg(f.value::text), '{}')
      from jsonb_array_elements_text(coalesce(pkg -> 'features', '[]'::jsonb)) f(value)
    )
  from jsonb_array_elements(v_packages) pkg;

  if v_skill_ids is not null then
    insert into public.gig_skills (gig_id, skill_id)
    select v_gig.id, sid from unnest(v_skill_ids) sid;
  end if;

  return jsonb_build_object(
    'id', v_gig.id,
    'slug', v_gig.slug,
    'status', v_gig.status,
    'price_cents', v_gig.price_cents
  );
end;
$$;

create or replace function public.replace_gig_packages(
  p_owner uuid,
  p_gig_id uuid,
  p_packages jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gig public.gigs;
  v_profile public.profiles;
  v_basic_price integer;
begin
  select * into v_gig from public.gigs where id = p_gig_id for update;
  if v_gig is null or v_gig.freelancer_id <> p_owner then
    raise exception 'GIG_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_gig.status = 'removed' then
    raise exception 'FORBIDDEN: removed listings cannot be modified'
      using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_owner;
  if v_profile is null
    or v_profile.role <> 'freelancer'
    or v_profile.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_packages is null or jsonb_typeof(p_packages) <> 'array'
    or jsonb_array_length(p_packages) = 0
    or jsonb_array_length(p_packages) > 3 then
    raise exception 'VALIDATION: 1-3 packages required' using errcode = '22000';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(p_packages) pkg
    where pkg ->> 'tier' = 'basic'
  ) then
    raise exception 'VALIDATION: basic package required' using errcode = '22000';
  end if;
  if (select count(distinct pkg ->> 'tier') from jsonb_array_elements(p_packages) pkg)
    <> jsonb_array_length(p_packages) then
    raise exception 'VALIDATION: duplicate package tiers' using errcode = '22000';
  end if;
  select (pkg ->> 'price_cents')::integer into v_basic_price
  from jsonb_array_elements(p_packages) pkg
  where pkg ->> 'tier' = 'basic';
  if v_basic_price is null or v_basic_price <= 0 then
    raise exception 'VALIDATION: basic package price required' using errcode = '22000';
  end if;

  delete from public.gig_packages where gig_id = p_gig_id;
  insert into public.gig_packages (
    gig_id, tier, name, description, price_cents, delivery_days, revisions, features
  )
  select
    p_gig_id,
    (pkg ->> 'tier')::text,
    pkg ->> 'name',
    pkg ->> 'description',
    (pkg ->> 'price_cents')::integer,
    (pkg ->> 'delivery_days')::integer,
    coalesce((pkg ->> 'revisions')::integer, 1),
    (
      select coalesce(array_agg(f.value::text), '{}')
      from jsonb_array_elements_text(coalesce(pkg -> 'features', '[]'::jsonb)) f(value)
    )
  from jsonb_array_elements(p_packages) pkg;

  update public.gigs
  set price_cents = v_basic_price, updated_at = pg_catalog.now()
  where id = p_gig_id
  returning * into v_gig;

  return jsonb_build_object('id', v_gig.id, 'price_cents', v_gig.price_cents);
end;
$$;

create or replace function public.set_gig_status(
  p_owner uuid,
  p_gig_id uuid,
  p_new text,
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gig public.gigs;
  v_profile public.profiles;
begin
  select * into v_gig from public.gigs where id = p_gig_id for update;
  if v_gig is null or v_gig.freelancer_id <> p_owner then
    raise exception 'GIG_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_profile from public.profiles where id = p_owner;
  if v_profile is null
    or v_profile.role <> 'freelancer'
    or v_profile.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_new not in ('active', 'paused', 'removed') then
    raise exception 'VALIDATION: invalid status' using errcode = '22000';
  end if;

  if p_expected_updated_at is not null
    and v_gig.updated_at is distinct from p_expected_updated_at then
    raise exception 'CONCURRENT_UPDATE' using errcode = '40001';
  end if;

  if v_gig.status::text <> p_new then
    case v_gig.status::text
      when 'draft' then
        if p_new = 'paused' then
          raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
        end if;
      when 'active' then
        null;  -- active -> paused | removed
      when 'paused' then
        null;  -- paused -> active | removed
      else
        raise exception 'INVALID_TRANSITION: removed is terminal'
          using errcode = 'P0001';
    end case;

    if p_new = 'active' and not exists (
      select 1 from public.gig_packages gp where gp.gig_id = p_gig_id
    ) then
      raise exception 'NO_PACKAGES' using errcode = 'P0001';
    end if;

    update public.gigs
    set status = p_new::public.gig_status, updated_at = pg_catalog.now()
    where id = p_gig_id
    returning * into v_gig;
  end if;

  return jsonb_build_object('id', v_gig.id, 'status', v_gig.status);
end;
$$;

create or replace function public.update_gig(
  p_owner uuid,
  p_gig_id uuid,
  p_fields jsonb,
  p_skill_ids uuid[] default null,
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gig public.gigs;
  v_profile public.profiles;
  v_key text;
  v_title text;
  v_description text;
  v_category_id uuid;
  v_delivery integer;
  v_revisions integer;
  v_cover text;
  v_has_category boolean := false;
  v_has_cover boolean := false;
begin
  if p_fields is not null then
    for v_key in select k from jsonb_object_keys(p_fields) k loop
      if v_key not in (
        'title', 'description', 'category_id', 'delivery_days',
        'revisions', 'cover_image_path'
      ) then
        raise exception 'VALIDATION: field % is not editable', v_key
          using errcode = '22000';
      end if;
    end loop;
  end if;

  select * into v_gig from public.gigs where id = p_gig_id for update;
  if v_gig is null or v_gig.freelancer_id <> p_owner then
    raise exception 'GIG_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_gig.status = 'removed' then
    raise exception 'FORBIDDEN: removed listings cannot be modified'
      using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_owner;
  if v_profile is null
    or v_profile.role <> 'freelancer'
    or v_profile.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_expected_updated_at is not null
    and v_gig.updated_at is distinct from p_expected_updated_at then
    raise exception 'CONCURRENT_UPDATE' using errcode = '40001';
  end if;

  v_title := v_gig.title;
  v_description := v_gig.description;
  v_category_id := v_gig.category_id;
  v_delivery := v_gig.delivery_days;
  v_revisions := v_gig.revisions;
  v_cover := v_gig.cover_image_path;

  if p_fields is not null then
    if p_fields ? 'title' then
      v_title := p_fields ->> 'title';
      if v_title is null or pg_catalog.length(v_title) < 8
        or pg_catalog.length(v_title) > 120 then
        raise exception 'VALIDATION: title length 8-120' using errcode = '22000';
      end if;
    end if;
    if p_fields ? 'description' then
      v_description := p_fields ->> 'description';
      if v_description is null or pg_catalog.length(v_description) < 50
        or pg_catalog.length(v_description) > 10000 then
        raise exception 'VALIDATION: description length 50-10000'
          using errcode = '22000';
      end if;
    end if;
    if p_fields ? 'category_id' then
      v_has_category := true;
      v_category_id := nullif(p_fields ->> 'category_id', '')::uuid;
      if v_category_id is not null and not exists (
        select 1 from public.categories c where c.id = v_category_id
      ) then
        raise exception 'VALIDATION: unknown category' using errcode = '22000';
      end if;
    end if;
    if p_fields ? 'delivery_days' then
      v_delivery := (p_fields ->> 'delivery_days')::integer;
      if v_delivery is null or v_delivery < 1 or v_delivery > 365 then
        raise exception 'VALIDATION: delivery days 1-365' using errcode = '22000';
      end if;
    end if;
    if p_fields ? 'revisions' then
      v_revisions := (p_fields ->> 'revisions')::integer;
      if v_revisions is null or v_revisions < 0 or v_revisions > 20 then
        raise exception 'VALIDATION: revisions 0-20' using errcode = '22000';
      end if;
    end if;
    if p_fields ? 'cover_image_path' then
      v_has_cover := true;
      v_cover := nullif(p_fields ->> 'cover_image_path', '');
    end if;
  end if;

  update public.gigs
  set title = v_title,
      description = v_description,
      category_id = case when v_has_category then v_category_id
                    else v_gig.category_id end,
      delivery_days = v_delivery,
      revisions = v_revisions,
      cover_image_path = case when v_has_cover then v_cover
                         else v_gig.cover_image_path end,
      updated_at = pg_catalog.now()
  where id = p_gig_id
  returning * into v_gig;

  if p_skill_ids is not null then
    if array_length(p_skill_ids, 1) > 10 then
      raise exception 'VALIDATION: at most 10 skills' using errcode = '22000';
    end if;
    if exists (
      select 1 from unnest(p_skill_ids) sid
      where not exists (select 1 from public.skills sk where sk.id = sid)
    ) then
      raise exception 'VALIDATION: unknown skill' using errcode = '22000';
    end if;
    delete from public.gig_skills where gig_id = p_gig_id;
    if array_length(p_skill_ids, 1) > 0 then
      insert into public.gig_skills (gig_id, skill_id)
      select p_gig_id, sid from unnest(p_skill_ids) sid;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_gig.id,
    'title', v_gig.title,
    'description', v_gig.description,
    'delivery_days', v_gig.delivery_days,
    'revisions', v_gig.revisions,
    'cover_image_path', v_gig.cover_image_path
  );
end;
$$;

-- ───────────────────────── gig policy hardening ─────────────────────────
-- Defense-in-depth strengthening (replaces policies from migration 0002; the
-- original file is untouched): RLS previously checked only freelancer_id, so a
-- client-role user could create or edit a gig "for themselves" over direct SQL
-- access. Role + active-status checks now mirror the API-layer authorization.

drop policy gigs_insert_own on public.gigs;
create policy gigs_insert_own on public.gigs
  for insert with check (
    freelancer_id = auth.uid()
    and status in ('draft', 'active')
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'freelancer'
        and p.status = 'active'
    )
  );

drop policy gigs_update_own on public.gigs;
create policy gigs_update_own on public.gigs
  for update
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
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'freelancer'
        and p.status = 'active'
    )
  );

drop policy gigs_admin_all on public.gigs;
create policy gigs_admin_all on public.gigs
  for all using (public.is_admin()) with check (public.is_admin());
-- SECURITY FIX (found by Phase 4 tests): the original admin policy from 0002 was
-- `for all using (is_admin()) with check (true)`. PostgreSQL ignores the USING
-- clause of a FOR ALL policy on INSERT and applies only WITH CHECK, so the old
-- definition allowed ANY authenticated role to insert gig rows over direct SQL
-- access. WITH CHECK now re-asserts the admin check on every operation.

-- ───────────────────────── public search RPC ─────────────────────────
-- PostgREST cannot ORDER BY ts_rank, so queries with a search term (or the
-- relevance sort) run through this RPC instead of a plain listing query.
-- SECURITY INVOKER: the function itself filters status = 'active', so it exposes
-- exactly what the public SELECT policy exposes regardless of the calling role.

create or replace function public.search_gigs(
  p_query text default null,
  p_category_slug text default null,
  p_skill_slug text default null,
  p_min_price_cents integer default null,
  p_max_price_cents integer default null,
  p_min_rating numeric default null,
  p_delivery_days integer default null,
  p_sort text default 'relevance',
  p_page integer default 1,
  p_page_size integer default 24
)
returns table (
  o_id uuid,
  o_slug text,
  o_title text,
  o_price_cents integer,
  o_delivery_days integer,
  o_revisions integer,
  o_cover_image_path text,
  o_avg_rating numeric,
  o_review_count integer,
  o_category_id uuid,
  o_created_at timestamptz,
  o_freelancer_id uuid,
  o_freelancer_name text,
  o_freelancer_avatar text,
  o_freelancer_verified boolean,
  o_freelancer_headline text,
  o_freelancer_city text,
  o_freelancer_country text,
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
    when 'price_asc' then 'm.price_cents asc, m.created_at desc'
    when 'price_desc' then 'm.price_cents desc, m.created_at desc'
    when 'newest' then 'm.created_at desc'
    when 'rating' then 'm.avg_rating desc nulls last, m.review_count desc, m.created_at desc'
    else 'm.rank desc nulls last, m.avg_rating desc nulls last, m.review_count desc, m.created_at desc'
  end;

  return query execute
    $sql$
      select m.id as o_id, m.slug as o_slug, m.title as o_title,
             m.price_cents as o_price_cents, m.delivery_days as o_delivery_days,
             m.revisions as o_revisions, m.cover_image_path as o_cover_image_path,
             m.avg_rating as o_avg_rating, m.review_count as o_review_count,
             m.category_id as o_category_id, m.created_at as o_created_at,
             m.freelancer_id as o_freelancer_id, m.freelancer_name as o_freelancer_name,
             m.freelancer_avatar as o_freelancer_avatar,
             m.freelancer_verified as o_freelancer_verified,
             m.freelancer_headline as o_freelancer_headline,
             m.freelancer_city as o_freelancer_city,
             m.freelancer_country as o_freelancer_country,
             m.total_count as o_total_count
      from (
        select g.id, g.slug, g.title, g.price_cents, g.delivery_days, g.revisions,
               g.cover_image_path, g.avg_rating, g.review_count, g.category_id, g.created_at,
               p.id as freelancer_id, p.full_name as freelancer_name,
               p.avatar_url as freelancer_avatar, p.is_verified as freelancer_verified,
               p.headline as freelancer_headline, p.city as freelancer_city,
               p.country as freelancer_country,
               count(*) over () as total_count,
               ts_rank(
                 to_tsvector('english', g.title || ' ' || g.description),
                 plainto_tsquery('english', $1)
               ) as rank
        from public.gigs g
        join public.profiles p on p.id = g.freelancer_id
        where g.status = 'active'
          and ($1 is null or to_tsvector('english', g.title || ' ' || g.description)
                 @@ plainto_tsquery('english', $1))
          and ($2 is null or g.category_id = (select c.id from public.categories c where c.slug = $2))
          and ($3 is null or exists (
                 select 1 from public.gig_skills gs
                 join public.skills sk on sk.id = gs.skill_id
                 where gs.gig_id = g.id and sk.slug = $3))
          and ($4 is null or g.price_cents >= $4)
          and ($5 is null or g.price_cents <= $5)
          and ($6 is null or g.avg_rating >= $6)
          and ($7 is null or g.delivery_days <= $7)
      ) m
    $sql$
    || ' order by ' || v_order || ' limit $8 offset $9'
    using p_query, p_category_slug, p_skill_slug, p_min_price_cents, p_max_price_cents,
          p_min_rating, p_delivery_days, v_page_size, (v_page - 1) * v_page_size;
end;
$$;

-- ───────────────────────── EXECUTE grants ─────────────────────────

revoke execute on function public.create_gig(uuid, jsonb)
  from public, anon, authenticated;
revoke execute on function public.replace_gig_packages(uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke execute on function public.set_gig_status(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
revoke execute on function public.update_gig(uuid, uuid, jsonb, uuid[], timestamptz)
  from public, anon, authenticated;

grant execute on function public.create_gig(uuid, jsonb) to service_role;
grant execute on function public.replace_gig_packages(uuid, uuid, jsonb) to service_role;
grant execute on function public.set_gig_status(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.update_gig(uuid, uuid, jsonb, uuid[], timestamptz) to service_role;
