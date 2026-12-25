# Testing

## Test suites (all runnable, all green on current branch)

| Suite | Command | Scope | Status |
|---|---|---|---|
| DB security & RLS | `supabase/tests/run.sh` (also a dedicated CI job with a Postgres 17 service) | Assertions across migrations 0001–0014; impersonates client/freelancer/admin/unauthenticated + service_role; covers account-role/status gates, RPC atomicity/rollback, EXECUTE privilege matrix, project/proposal authorization, dispute evidence state, active-admin RLS, terminal proposal states, **actual sort-order verification for all 5 sort modes**, and search plan shapes | ✅ 200/200 plus saved-gig and concurrent-admin checks |
| API unit/integration | `npm test` | vitest + supertest covering auth, profile, marketplace, projects, orders, messaging, reviews, disputes, reports, admin and audit logs | ✅ API 215/215; web 2/2 |
| Lint | `npm run lint` | ESLint (typescript-eslint) monorepo-wide | ✅ |
| Typecheck | `npm run typecheck` | tsc for api + web | ✅ |
| Builds | `npm run build` | Next.js production build + API tsc build | ✅ |
| Query-plan benchmark | `EXPLAIN (ANALYZE, BUFFERS)` on 1,121 seeded active gigs (40 freelancers, 3,507 packages) | All 4 sort shapes + FTS relevance index-backed, 0.1–1.2 ms; plan shapes asserted in the DB suite | ✅ |

## How the DB suite works

`supabase/tests/setup.sql` emulates Supabase on vanilla PostgreSQL (`anon`,
`authenticated`, `service_role` roles; `auth.users`; `auth.uid()` from a session GUC).
`security_tests.sql` seeds fixtures as the service role, then switches identities and
asserts. `run.sh` creates a throwaway database, applies every migration, runs the
suite, and drops the database — exit code non-zero on any failure. **Test-only**: never
run `setup.sql` against a real Supabase project.

## Coverage rules

- Every RLS policy change must add/adjust assertions in `security_tests.sql`.
- Every API endpoint ships with request/response tests including failure paths (401,
  403, 404, 400).
- Critical workflows (register → hire → deliver → review → pay) get end-to-end tests in
  Phases 6–8.
- A test is only reported as passing if it was executed and its output checked.

## Gaps (tracked)

- Hosted Supabase behavior remains unverified without project credentials.
- Web component tests and E2E (Playwright) — deferred until Phase 3 UI exists.
- Load testing — Phase 5+.
