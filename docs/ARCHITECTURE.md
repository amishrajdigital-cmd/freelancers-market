# Architecture

## System shape (modular monolith)

```
Next.js (apps/web)  ──HTTP──▶  Express API (apps/api)  ──service-role──▶  Supabase
 React 18, TS,          REST /api/v1, Zod,              Postgres + RLS
 Tailwind               helmet, rate limits,            Auth (email/OAuth)
                        pino logging, JWT               Storage (private buckets)
                        verification
```

- **All writes go through the Express API.** The web app may use the Supabase JS SDK
  only for session management. This keeps business rules, audit, and payments in one
  auditable place.
- **RLS is defense-in-depth**, not the primary authorization layer — the Express API
  (JWT verification, DB-loaded roles/status, ownership checks, rate limits) is the
  primary boundary for its write path; RLS is fully tested (158 assertions) so any
  direct-SDK path stays safe too. The API's service-role client bypasses RLS by design
  (BYPASSRLS); that path's compensating controls and the `search_gigs` boundary are
  documented in `docs/SECURITY.md` and ADR-009/ADR-010.
- **Roles** (`client` / `freelancer` / `admin`) live in `profiles.role`; the API reads
  the role from the database per request and never trusts client claims.

## Backend structure (`apps/api`)

| Path | Responsibility |
|---|---|
| `src/config/env.ts` | Zod-validated env; Supabase keys required only in production |
| `src/lib/logger.ts` | pino structured logging with secret redaction |
| `src/lib/errors.ts` | `ApiError` + helpers (401/403/404) |
| `src/lib/supabase.ts` | Service-role client factory; fails closed when unconfigured |
| `src/middleware/auth.ts` | Bearer-token verification + profile-role loading + `requireRole` guards (DI-friendly for tests) |
| `src/middleware/errorHandler.ts` | Central JSON error mapping |
| `src/middleware/rateLimit.ts` | General + strict auth limiters (draft-7 headers) |
| `src/middleware/requestLogger.ts` | Request IDs + structured access logs |
| `src/routes/` | Versioned route modules |

Frontend structure (`apps/web`): Next.js App Router, `components/` design system,
`lib/` shared data. Shipped: landing page, full auth flows (register/login/verify/
reset), onboarding, dashboard, settings, **marketplace** — explore (`/gigs`) with
search/filters/sort/pagination, gig detail with package selector + save,
freelancer discovery (`/freelancers`) + public profile pages, gig management
(`/dashboard/gigs` create/edit/status), saved listings (`/saved`).

## Marketplace write path (Phase 4)

Gig writes never touch tables directly from the API's service-role client; they call
privileged Postgres functions (`create_gig`, `replace_gig_packages`, `set_gig_status`,
`update_gig`) that re-validate ownership, role eligibility (freelancer + active status),
field whitelists and optimistic-concurrency tokens (`expected_updated_at`) **inside the
database transaction**. This makes multi-row invariants (package-set atomicity, basic-tier
requirement for `active`, price↔basic-tier sync) impossible to violate from any caller,
including the API itself. The service-role key (`p_owner` caveat: the API *asserts* the
caller's identity from the verified JWT; the RPC trusts it only because that key never
leaves the API process) is documented in `docs/SECURITY.md` and ADR-009.

All listing reads run through `search_gigs`, a `SECURITY INVOKER` function — RLS governs
the plan for the invoking role. The API calls it with the service-role client (BYPASSRLS),
so on that path the binding restrictions are the function's own `status = 'active'`
filter and its public-card-only output, not RLS; SECURITY INVOKER (not DEFINER) keeps RLS
enforced if anon/authenticated roles ever invoke it directly. With or without a free-text
query — it is the only path that supports
every filter combination (category, skill, price, rating, delivery) together with all
four sort modes, exact counts and pagination. The `ORDER BY` is assembled from a
whitelist (no user-controlled SQL), full-text search uses the GIN index from migration
0001 and the sort shapes hit the partial active-status indexes; pagination is
offset-based with exact totals (count window), page ≤ 100, page_size ≤ 48.

## Key decisions

See `docs/DECISION_LOG.md` (ADR log). Summary: Next.js over SPA for SEO; API-first
writes over direct SDK writes; Razorpay behind a provider interface until Route
eligibility is confirmed; monorepo with npm workspaces.
