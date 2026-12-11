# Testing

## Test suites (all runnable, all green on current branch)

| Suite | Command | Scope | Status |
|---|---|---|---|
| DB security & RLS | `supabase/tests/run.sh` | 43 assertions across all migrations; impersonates client/freelancer/admin/unauthenticated + service_role | ✅ 43/43 |
| API unit/integration | `npm run test --workspace @fm/api` | vitest + supertest: health, error shapes, security headers, CORS, auth middleware chain (401/403/200/404), rate limiting 429 | ✅ 13/13 |
| Lint | `npm run lint` | ESLint (typescript-eslint) monorepo-wide | ✅ |
| Typecheck | `npm run typecheck` | tsc for api + web | ✅ |
| Builds | `npm run build` | Next.js production build (8 routes) + API tsc build | ✅ |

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

- Web component tests and E2E (Playwright) — deferred until Phase 3 UI exists.
- Load testing — Phase 5+.
