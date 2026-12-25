# Security

Release-blocking requirements and their current state.

## Measures in place (implemented + tested)

- **RLS on every table** (23/23) with least-privilege policies; full policy matrix in
  `docs/TECHNICAL_RISKS.md`.
- **Column-level grants** protecting `profiles.is_verified` / `role`, gig aggregates,
  proposal financials, notification payloads.
- **Role escalation prevention** enforced by trigger + default-deny; admin changes only
  via service role (server-side).
- **Reviews** restricted to participants of completed orders, one per author.
- **Proposal state machine** policy-enforced (freelancer: withdraw only; client:
  accept/reject only).
- **Signup role sanitization**: `handle_new_user()` SECURITY DEFINER trigger accepts only `freelancer` from untrusted signup metadata; every other value (including `admin`) becomes `client` — verified by DB tests.
- **Account status enforcement**: `profiles.status` (active/suspended/deactivated) checked in auth middleware and at login; deactivated accounts get `403 ACCOUNT_DEACTIVATED`; `status` is not user-writable (column grants).
- **No account enumeration**: forgot-password always returns an identical generic response; registration conflicts return 409 (accepted tradeoff, documented).
- **Executable policy test suite**: `supabase/tests/run.sh` impersonates
  client/freelancer/admin/unauthenticated identities (plus service_role), covering the
  RLS policy matrix, privileged-RPC authorization and EXECUTE privileges,
  atomicity/rollback, sort order, pagination and query-plan shapes. CI-runnable
  (`db-security` job), with Phase 7, 9 and 0013 regression coverage.
- **API hardening**: helmet, CORS allow-list, general + auth rate limits, JSON error
  mapping, Zod-validated env (production fails fast without Supabase keys), pino logs
  with secret redaction, request IDs.
- **Service-role key** only ever in `apps/api` environment; web app receives anon key
  only; `.env*` git-ignored; `.env.example` documents every variable.
- **No secrets in code/PRs**; placeholder-only env samples.

## Marketplace security (Phase 4)

- **Authorization layering**: API middleware (JWT + DB-loaded role/status + rate limits)
  is the primary boundary; privileged RPCs re-validate ownership, freelancer-role
  eligibility and whitelisted fields inside the DB transaction; RLS remains
  defense-in-depth for any direct-SDK path.
- **`p_owner` caveat**: with the service-role key an RPC cannot authenticate its caller;
  therefore that key is API-process-only (frontend uses no Supabase client at all —
  verified by grep) and every RPC maps foreign/unknown ids to 404 (`GIG_NOT_FOUND`).
- **Optimistic concurrency**: `expected_updated_at` on PATCH/status changes →
  `409 CONCURRENT_UPDATE` instead of lost updates.
- **No user-writable aggregates**: `avg_rating`/`review_count` are trigger-maintained;
  PATCH/status RPCs cannot touch them; gig packages/price/slug are not client-patchable.
- **RLS regression found & fixed**: `gigs_admin_all` `with check (true)` allowed any
  authenticated user to insert gigs directly (Postgres ignores `USING` for the INSERT leg
  of `FOR ALL`); recreated with `with check (public.is_admin())` in 0006 and covered by
  tests.

## Authorization policy follow-up (migrations 0013–0014)

The Phase 7/9 integration review found direct-Supabase paths that bypassed API/RPC
authorization. Migration 0013 closes these without changing the service-role API:

- Own-profile updates require `status = 'active'`.
- Project creation requires an active client; project content updates are column-limited
  so status and hired-freelancer changes remain exclusive to the project RPC workflow.
- Proposal creation and withdrawal require an active freelancer, and proposals can only
  target open projects. Migration 0014 also restricts direct status updates to rows
  already in the `pending`/`withdrawn` state, preventing terminal proposals from being
  reopened.
- Dispute evidence inserts require an active participant and an open or under-review
  dispute.
- Admin-only RLS paths require an active admin, and concurrent role/status changes are
  serialized so competing demotions cannot remove the final active admin.

The database security suite covers role/status denials, restricted project columns,
active-project proposal eligibility, terminal-proposal immutability, suspended-admin
RLS denial, resolved-dispute evidence rejection and concurrent admin demotion.

## Planned (phase-gated)

| Control | Phase | Notes |
|---|---|---|
| Account rate limits wired to auth routes | 3 ✅ | strict limiter on `/auth/*` |
| File upload validation (type/size allow-list, private buckets, signed URLs) | 3+ | Storage schema-ready |
| Webhook HMAC verification + idempotency | 8 | Razorpay `x-razorpay-signature`, unique `provider_ref` |
| Security headers/CSP refinement, dependency scanning (gitleaks, audit) | ongoing | to be added to CI |
| Pentest / external audit | pre-launch | human approval required |

## Threat model notes

- **IDOR**: every user-scoped read/write goes through ownership/participation
  predicates; tested.
- **Mass assignment**: column grants prevent protected-field writes; API uses explicit
  Zod schemas (never `req.body` passthrough).
- **Injection**: Supabase client parameterizes all queries; no dynamic SQL from user
  input (test-harness `format()` calls are test-only).
- **SECURITY DEFINER functions**: the Phase 4 write RPCs (0006) pin
  `set search_path = ''` with fully qualified object references and `EXECUTE` granted to
  `service_role` only; the 0001 triggers (`refresh_gig_rating`, `handle_new_user`) keep
  `search_path = public` (append-only migration, hardening deferred to Phase 11) but are
  mitigated: schema-level `CREATE` revoked from `PUBLIC`/`anon`/`authenticated` and
  direct `EXECUTE` revoked (trigger execution verified unaffected). `is_admin()` now
  pins an empty search path and requires an active admin; public EXECUTE remains
  necessary because RLS policies invoke it.
