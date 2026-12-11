# Technical Risk Review

Companion to `docs/AUDIT_AND_BLUEPRINT.md`. Risks identified before implementation,
with mitigations and the phase where each is addressed.

## High

| # | Risk | Impact | Mitigation | Phase |
|---|---|---|---|---|
| R1 | **Razorpay split payments (Route) eligibility is unverified.** Marketplace payouts require Razorpay Route (or RazorpayX Payouts) with KYC-approved business entity. | Payments phase blocked or redesigned late | Phase 3 keeps a payment-provider-agnostic `payments` table and an internal `PaymentProvider` interface; orders work in manual/offline mode until Route is approved. Verify Razorpay business KYC **before starting Phase 4**. | 3–4 |
| R2 | **Double-spend / race conditions on order state.** Two clients ordering the same gig slot, or concurrent status transitions (deliver ↔ dispute), can corrupt financial state. | Financial integrity | All order transitions executed server-side via a single `OrderService` with row-level locking (`select ... for update`) and an allowed-transition state machine; DB CHECKs on amounts. | 3 |
| R3 | **Webhook trust.** Razorpay/Supabase webhooks arriving at the API must be authenticated, or orders can be forged. | Fraud | HMAC signature verification (Razorpay `x-razorpay-signature`; Supabase webhook secret), raw-body capture before JSON parsing, idempotency via unique `provider_ref`. | 4 |
| R4 | **Service-role key leakage.** A single accidental commit/log of `SUPABASE_SERVICE_ROLE_KEY` bypasses all RLS. | Catastrophic | Key lives only in API runtime env (never in `apps/web`, never in client bundles). `.env*` git-ignored, `.env.example` documents shape; CI secret-scanning (gitleaks); key rotation runbook. | 0 (CI) |

## Medium

| # | Risk | Impact | Mitigation | Phase |
|---|---|---|---|---|
| R5 | **RLS + API dual authorization can drift** (API allows what RLS forbids or vice versa). | Confusing 403s or silent gaps | The API is the only write path; RLS treated as a backstop. Authorization matrix documented per endpoint; integration tests assert both API behavior and policy SQL. | 1–3 |
| R6 | **`profiles` RLS recursion** — policies querying `profiles` from `profiles` policies loop infinitely. | Migration failure | Admin check lives in a `SECURITY DEFINER` `is_admin()` function, `search_path` pinned. Applied in migration 0002. | 0 |
| R7 | **Supabase Auth JWT vs custom roles mismatch** — role read from a stale JWT if cached client-side. | Privilege confusion | Role is read from `profiles` server-side per request (cheap, indexed), never trusted from the JWT claims. | 1 |
| R8 | **Escrow legal/compliance**: holding client funds creates obligations (refund policy, dispute SLA, invoicing/tax like GST in India). | Legal exposure | Dispute workflow with SLA in Phase 5; ToS/Privacy/Refund pages before launch; consult a CA for GST on platform fees. | 5–6 |
| R9 | **File deliverables abuse** (malware, oversized files). | Security/ops | Storage bucket private, size + MIME allow-list, per-order quota, signed short-lived URLs, admin takedown tooling. | 3, 5 |
| R10 | **Search quality at scale** — Postgres full-text is adequate to ~100k gigs; trigram fallback for typos. | UX plateau | GIN tsvector index already in schema; swap in Meilisearch behind a search-service interface only if metrics demand. | 5 |

## Low

| # | Risk | Impact | Mitigation | Phase |
|---|---|---|---|---|
| R11 | **Monorepo tooling drift** between apps (TS/lint versions). | CI churn | Single root `package-lock.json` via npm workspaces; shared `tsconfig.base.json`; one CI pipeline builds both. | 0 |
| R12 | **Realtime messaging abuse** (spam, harassment between users). | Trust & safety | Rate limits on message endpoints, report/block in Phase 5, notification digests instead of raw email on every message. | 3, 5 |
| R13 | **Timezone bugs in deadlines** (`deadline date` + payout timing). | Disputes | Store UTC timestamps everywhere; only render in user TZ; deadline interpreted end-of-day UTC and stated in UI. | 3 |

## Decisions locked for Phase 0

1. Frontend: **Next.js + TypeScript** (App Router), Tailwind CSS.
2. API: **Node.js + Express + TypeScript**; Zod validation; JWT verification middleware lands in Phase 1.
3. DB/Auth: **Supabase** (Postgres migrations in `supabase/migrations`, RLS enabled on every table).
4. Payments: **Razorpay** — provider-agnostic internal interface until Route eligibility is confirmed (R1).
5. Secrets: environment variables only; `.env.example` committed, real `.env` ignored; service-role key never leaves the API process.
6. Branching: all work on `vibe/*` development branches; `main` receives changes only via merged PRs.
