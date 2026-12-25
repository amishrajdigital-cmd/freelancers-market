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

## Security hardening (migration 0003 — post-review fixes)

Findings from the pre-merge security review of PR #2, all fixed in
`supabase/migrations/0003_security_hardening.sql` and covered by the executable
test suite in `supabase/tests/` (34 assertions; run with `supabase/tests/run.sh`).

| # | Finding | Fix | Test |
|---|---|---|---|
| H1 | Users could set their own `is_verified = true` via the profile UPDATE policy. | Column-level grants: authenticated can update only `full_name, headline, bio, avatar_url, country, hourly_rate_cents`. Verified flag set via service role. | user cannot set own is_verified; granted columns still editable |
| H2 | `reviews_insert_own` allowed a review of any order, even non-participants or non-completed orders. | Policy now requires `author_id = auth.uid()` AND participant of the order AND `order.status = 'completed'`; unique constraint allows one review per author per order. | review blocked on non-completed order / non-participant; participant of completed order succeeds |
| H3 | Proposal UPDATE policy let a freelancer set `accepted` on their own proposal and edit bid/cover letter. | Split policies: freelancer may only move `pending ↔ withdrawn`; only the project's client may set `accepted`/`rejected`. `WITH CHECK` includes the role condition — PostgreSQL ORs `WITH CHECK` across permissive policies, so omitting it would have left a loophole. Column grants reduce authenticated UPDATE to `status` only. | freelancer cannot accept own proposal / modify bid or cover letter; client accepts; unrelated freelancer sees nothing |
| H4 | Gig owners could write `avg_rating` / `review_count` directly (fake ratings). | Column grants exclude aggregate columns; `refresh_gig_rating()` is now `SECURITY DEFINER` so trigger maintenance still works for low-privilege callers. | direct writes denied; aggregates still update after a review |
| H5 | Role escalation. | Verified impossible for ordinary users: `prevent_role_change()` trigger, no INSERT policy on `profiles`, no admin-readable path. **Bug found & fixed:** the original trigger blocked even `service_role`, deadlocking first-admin promotion; it now allows only privileged actors (`service_role`/owner/superuser). | escalation attempts fail; service-role promotion succeeds |
| H6 | Documentation claimed 14 tables; schema defines **17**. | Blueprint corrected (conversations/participants/messages split, `audit_logs` added). | — |
| H7 | Full RLS audit. | See table below. `notifications` additionally reduced to `read_at`-only updates. | 34 assertions across identity/visibility/write paths |

### RLS audit summary (post-hardening)

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | public | none (trigger only) | active own row, granted columns; service role | none |
| categories / skills | public | service role only | service role only | none |
| freelancer_skills | public | own | own | own |
| gigs | active/owner/active admin | owner (draft/active) | owner, granted columns; active admin | active admin |
| projects | open/owner/active admin | active client only | active client, content columns only; state/hiring through RPC | none |
| proposals | participants/active admin | active freelancer, `pending`, open project | active freelancer (`pending↔withdrawn`), status column only | none |
| orders / payments / disputes | participants/active admin | service role only | service role only | none |
| order_deliverables | participants/active admin | service role only | service role only | none |
| reviews | public | participant of completed order | none (immutable) | none |
| conversations / participants / messages | participants only | messages: participant sender only | none | none |
| notifications | own | service role only | own, `read_at` column only | none |
| audit_logs | active admin | service role only | none | none |
| portfolio_items | public | owner (freelancer) | owner | owner |
| gig_packages | gig-visible (active/owner/active admin) | gig owner | gig owner | gig owner |
| payouts | own (freelancer) / active admin | service role only | service role only | none |
| refunds | order participants / active admin | service role only | service role only | none |
| dispute_evidence | dispute participants / active admin | active participants on active disputes | service role only | none |
| saved_gigs / saved_freelancers | own | own | own | own |
| reports | own (reporter) / active admin | authenticated (status open only) | active admin only | none |

Residual notes: (1) DELETE access is intentionally absent everywhere except
`freelancer_skills` and admin-on-gigs — soft-delete/status transitions are the API's job;
(2) the audit relies on RLS + grants under the direct-Supabase-SDK path; the Express API
remains the primary write path (defense in depth, R5).

Migrations 0013–0014 enforce these active-account and workflow boundaries and add
regression assertions for the direct-Supabase paths identified during Phase 7/9
integration. Migration 0014 also makes admin RLS checks active-status-aware, prevents
terminal proposal state rewrites, and serializes admin role/status changes.

## Phase 4 residuals (marketplace)

- **Legacy `SECURITY DEFINER` search paths.** `refresh_gig_rating` and `handle_new_user`
  (migration 0001) retain `search_path = public` bodies. Mitigations applied in 0006:
  schema-level `CREATE` revoked from `PUBLIC`/`anon`/`authenticated` (blocks search-path
  object shadowing by unprivileged users) and direct `EXECUTE` revoked (triggers still
  fire — verified by test). `is_admin()` now pins an empty search path but keeps public
  EXECUTE because RLS policies call it. Fully rewriting the 0001 function bodies is an
  append-only migration deferred to Phase 11's final security pass; until then the residual risk is
  a superuser/owner-shadowing pattern, which the CREATE revocation forecloses for
  ordinary roles.
- **`p_owner` trust boundary.** Privileged RPCs cannot authenticate callers themselves
  (service-role key). Documented in ADR-009; risk accepted because the key never leaves
  the API process and the API re-validates ownership before each call.
- **`TEMP` privilege on `public` schema** not yet revoked (needs a live-project check;
  deferred to Phase 11).
- **Live behavior unverified.** No Supabase project credentials exist yet: RLS/RPC
  behavior is proven by the local vanilla-Postgres suite (200 assertions plus saved-gig
  and concurrent-admin checks), not against a
  hosted project.

## Decisions locked for Phase 0

1. Frontend: **Next.js + TypeScript** (App Router), Tailwind CSS.
2. API: **Node.js + Express + TypeScript**; Zod validation; JWT verification middleware lands in Phase 1.
3. DB/Auth: **Supabase** (Postgres migrations in `supabase/migrations`, RLS enabled on every table).
4. Payments: **Razorpay** — provider-agnostic internal interface until Route eligibility is confirmed (R1).
5. Secrets: environment variables only; `.env.example` committed, real `.env` ignored; service-role key never leaves the API process.
6. Branching: all work on `vibe/*` development branches; `main` receives changes only via merged PRs.
