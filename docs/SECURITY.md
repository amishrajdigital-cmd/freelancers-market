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
- **Executable policy test suite**: `supabase/tests/run.sh` — 51 assertions
  impersonating client/freelancer/admin/unauthenticated identities. CI-runnable.
- **API hardening**: helmet, CORS allow-list, general + auth rate limits, JSON error
  mapping, Zod-validated env (production fails fast without Supabase keys), pino logs
  with secret redaction, request IDs.
- **Service-role key** only ever in `apps/api` environment; web app receives anon key
  only; `.env*` git-ignored; `.env.example` documents every variable.
- **No secrets in code/PRs**; placeholder-only env samples.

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
- **SECURITY DEFINER functions**: all pin `search_path = public`; enumerated in
  `docs/DATABASE_SCHEMA.md`.
