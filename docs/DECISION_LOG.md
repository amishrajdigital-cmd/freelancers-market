# Decision Log

Append-only. Each entry: context, decision, rationale.

## ADR-001 — Frontend: Next.js 14 App Router over Vite SPA
Marketplace gig/profile/project pages need SEO and fast first paint for organic
acquisition. SSR/ISR in Next.js gives this without a second rendering service.
Trade-off: heavier build; accepted.

## ADR-002 — API-first writes; RLS as defense-in-depth
All writes flow through Express (service role server-side). RLS remains enabled and
tested on every table so direct-SDK paths stay safe. Rationale: business rules, audit
logging, and payment logic in one place; RLS-only authorization scatters rules across
policies and is hard to test. Trade-off: API must be careful to enforce the same rules
— mitigated by shared policy tests.

## ADR-003 — Roles in `profiles.role`, not a separate table or JWT claims
Single source of truth, cheap per-request lookup, no stale-JWT privilege confusion.
The API re-reads the role from the DB per request; JWT is used only to establish
identity.

## ADR-004 — Money as integer cents (paise)
Avoids float rounding in financial records; INR-first, currency-agnostic format.

## ADR-005 — Razorpay behind a provider interface
Marketplace split payouts need Razorpay Route eligibility (KYC + bank approvals) which
is **not yet verified**. Schema (payments/payouts/refunds) is provider-agnostic; Phase
8 starts with a mock/test-mode provider. No escrow claims until the provider and legal
structure support it.

## ADR-006 — Executable RLS test suite on vanilla Postgres
`supabase/tests/` emulates Supabase roles/auth.uid() locally so policy regressions are
caught in CI without a live project. Found and fixed 3 real bugs during Phase 1
(promotion deadlock, WITH CHECK OR-loophole on proposals, missing service-role grants).

## ADR-007 — Column-level grants for protected fields
RLS policies cannot reference OLD values in WITH CHECK, so "don't touch this column"
is enforced with Postgres column privileges (`revoke update` + targeted `grant`).
Applied to profiles, gigs, proposals, notifications.

## ADR-008 — Modular monolith, no microservices
Single Express app with route/service layering; scale later by extraction if metrics
demand. Keeps hosting cost and operational complexity low for launch.
