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
- **RLS is defense-in-depth**, not the primary authorization layer — but it is fully
  tested (43 assertions) so direct-SDK paths stay safe too.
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
`lib/` shared data. Landing page shipped; auth-gated pages are placeholders until
Phase 3.

## Key decisions

See `docs/DECISION_LOG.md` (ADR log). Summary: Next.js over SPA for SEO; API-first
writes over direct SDK writes; Razorpay behind a provider interface until Route
eligibility is confirmed; monorepo with npm workspaces.
