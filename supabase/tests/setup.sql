-- Test-only emulation of the Supabase environment on vanilla PostgreSQL.
-- DO NOT run against a real Supabase project (it already provides all of this).

-- Supabase roles
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end;
$$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;

-- auth schema subset used by the migrations
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key,
  email text not null,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- auth.uid() derived from a session GUC so tests can impersonate JWT subjects
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

-- test result capture
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

create table if not exists tests.results (
  name text primary key,
  passed boolean not null,
  detail text
);

create or replace function tests.record(p_name text, p_passed boolean, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = public, tests
as $$
begin
  insert into tests.results (name, passed, detail)
  values (p_name, p_passed, p_detail)
  on conflict (name) do update
    set passed = excluded.passed, detail = excluded.detail;
end;
$$;

grant execute on function tests.record(text, boolean, text) to authenticated, anon, service_role;

-- assertions usable while impersonating any role
create or replace function tests.assert_true(p_cond boolean, p_name text, p_detail text default null)
returns void
language plpgsql
as $$
begin
  if p_cond is true then
    perform tests.record(p_name, true, p_detail);
  else
    perform tests.record(p_name, false, p_detail);
  end if;
end;
$$;

create or replace function tests.assert_error(p_sql text, p_name text)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
    perform tests.record(p_name, false, 'expected an error, none raised');
  exception when others then
    perform tests.record(p_name, true, sqlstate || ': ' || left(sqlerrm, 140));
  end;
end;
$$;

create or replace function tests.assert_rowcount(p_sql text, p_expected integer, p_name text)
returns void
language plpgsql
as $$
declare
  v_rows bigint;
begin
  execute p_sql;
  get diagnostics v_rows = row_count;
  perform tests.record(p_name, v_rows = p_expected,
    format('expected %s rows, got %s', p_expected, v_rows));
end;
$$;

create or replace function tests.assert_query_count(p_sql text, p_expected integer, p_name text)
returns void
language plpgsql
as $$
declare
  v_count integer;
begin
  execute p_sql into v_count;
  perform tests.record(p_name, v_count = p_expected,
    format('expected %s, got %s', p_expected, v_count));
end;
$$;

grant execute on function
  tests.assert_true(boolean, text, text),
  tests.assert_error(text, text),
  tests.assert_rowcount(text, integer, text),
  tests.assert_query_count(text, integer, text)
to authenticated, anon, service_role;
