# Testing

## Test suites (all runnable, all green on current branch)

| Suite | Command | Scope | Status |
|---|---|---|---|
| DB security & RLS | `supabase/tests/run.sh` (also a dedicated CI job with a Postgres 17 service) | 158 assertions across migrations 0001–0010 (0011 assertions added, pending run); impersonates client/freelancer/admin/unauthenticated + service_role; includes signup role-sanitization, account-status checks, RPC atomicity/rollback, EXECUTE privilege matrix, gig policy matrix, **actual sort-order verification for all 5 sort modes**, search plan shapes (under `enable_seqscan = off`) | ✅ 158/158 through 0010 |
| API unit/integration | `npm run test --workspace @fm/api` | vitest + supertest with in-memory ports: health, CORS, headers, rate limiting, full auth flows (register/login/refresh/logout/forgot/reset, status blocks incl. suspended + deactivated), profile ownership/IDOR, validation, completion, gig endpoints (auth chain, mass-assignment, ownership, **sort-order assertions against distinct fixtures**, category/skill/price/rating/delivery filter combinations, out-of-range-page total recovery (unit-tested against the Supabase store with a scripted client), status transitions, saved gigs, discovery, `GET /me/gigs/:id`), project endpoints (auth chains for client/freelancer roles, mass-assignment, ownership/IDOR, duplicate-proposal and closed-project rejection, accept handoff with sibling rejection + project lock, saved freelancers), out-of-range pagination, trust & safety endpoints (reviews, disputes + evidence, reports, admin moderation) | ✅ 204/204 |
| Lint | `npm run lint` | ESLint (typescript-eslint) monorepo-wide | ✅ |
| Typecheck | `npm run typecheck` | tsc for api + web | ✅ |
| Builds | `npm run build` | Next.js production build (27 routes) + API tsc build | ✅ |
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

- DB security suite execution for migration 0011 — Phase 7 assertions are added to
  `security_tests.sql` and the 0011 EXECUTE-grant check is wired into `run.sh`, but they
  still need a local Postgres run (no Postgres in the current sandbox).
- Web component tests and E2E (Playwright) — deferred until Phase 3 UI exists.
- Load testing — Phase 5+.
