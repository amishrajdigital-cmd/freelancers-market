# Database Security Tests

Executable RLS and privilege tests for the migrations in `supabase/migrations/`.

## How it works

`setup.sql` emulates the parts of Supabase that the schema depends on, on a
vanilla PostgreSQL instance:

- the `anon`, `authenticated`, `service_role` roles (`service_role` with `bypassrls`)
- a minimal `auth.users` table and `auth.uid()` function (reads the
  `request.jwt.claim.sub` session GUC, so tests impersonate JWT subjects)

`security_tests.sql` seeds users/orders/proposals as the service role, then
impersonates different users and asserts on every policy defined in
`0002_rls_policies.sql` and `0003_security_hardening.sql`.

## Running

```bash
supabase/tests/run.sh          # local PostgreSQL, e.g. via apt/docker
```

The script creates a throwaway database, applies all migrations, runs the suite
and drops the database. It exits non-zero if any assertion fails. It is
**test-only** — never run `setup.sql` against a real Supabase project.

On a real project, apply migrations with `supabase db push` (or CI with
`supabase db reset`) after review.
