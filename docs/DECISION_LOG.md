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

## ADR-009 — Privileged-RPC write boundary for gigs (Phase 4)

Gig creation, package replacement, status transitions and field updates are single
Postgres functions (`SECURITY DEFINER`, `set search_path = ''`, fully qualified names,
`EXECUTE` granted to `service_role` only) instead of multi-statement API code. Reasons:
package-set replacement and the "active requires a basic package" invariant span several
rows and must be atomic under concurrency; enforcing them next to the data makes them
hold for every caller, not just our API. **Caveat made explicit:** `p_owner` is an
API-supplied parameter — with the service-role key the RPC cannot independently
authenticate the caller, so the primary authorization boundary remains the API
(JWT verification, DB-loaded role + account status, ownership pre-checks and rate
limiting); the RPC is the tamper-proof second line, not a substitute. The service-role
key is API-process-only and never reaches the frontend (verified: no Supabase client in
`apps/web`).

## ADR-010 — Search implementation (Phase 4)

`search_gigs` is a `SECURITY INVOKER` plpgsql function — RLS governs the plan for
whichever role invokes it. Note the actual boundary for the API path: the API calls it
with the service-role client, whose Postgres role has BYPASSRLS, so RLS does **not**
constrain that execution context. What restricts the read is (a) the function body's own
`status = 'active'` filter at the data level, (b) its restriction to public card fields,
and (c) the service-role key never leaving the API process. SECURITY INVOKER (rather
than DEFINER) still matters: invoked by anon/authenticated roles directly, RLS applies —
a SECURITY DEFINER search function would bypass RLS for every caller.
Relevance = `ts_rank(to_tsvector(title || ' ' || description), plainto_tsquery(q))`
backed by the GIN index from migration 0001; rating sort uses a partial index keyed
`avg_rating desc nulls last, review_count desc` (explicit `NULLS LAST` because Postgres
defaults to `NULLS FIRST` for `DESC`). Pagination is offset-based with exact totals via
`count(*) over ()` — correct for page ≤ 100; keyset pagination is the documented upgrade
path if listing volume grows past that. Plans for all four sort shapes plus FTS are
asserted in the test suite (under `enable_seqscan = off`) and were benchmarked with
`EXPLAIN (ANALYZE, BUFFERS)` on 1,121 active gigs: every shape index-backed, ≤ 1.2 ms.

## ADR-011 — RLS hardening discovered while wiring gig policies (Phase 4)

Reviewing policy behavior for Phase 4 surfaced that `gigs_admin_all` (migration 0002)
used `FOR ALL ... with check (true)`; PostgreSQL ignores the `USING` clause for the
INSERT leg of `FOR ALL` policies, so any authenticated user could insert gig rows
directly. Fixed in 0006 by recreating the policy with `with check (public.is_admin())`
— additive, tested (client-role direct-insert denial + admin regression test in
`security_tests.sql`). Also strengthened `gigs_insert_own`/`gigs_update_own` with
freelancer-role + active-account existence checks.
