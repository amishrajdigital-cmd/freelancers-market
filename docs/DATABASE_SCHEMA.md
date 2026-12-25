# Database Schema

PostgreSQL (Supabase). Migrations live in `supabase/migrations/`, applied in order.
**28 tables** after migration 0009 (17 in 0001, 8 in 0004, 1 each in 0005/0006,
`project_skills` in 0009, plus privileged RPCs in 0007 and 0009). Migrations 0010–0014
add no tables: 0010 adds orders/messaging RPCs, 0011 adds reviews/trust RPCs and two
columns to `disputes`, 0012 adds admin/analytics RPCs, 0013 tightens direct-Supabase
write policies and project column grants, and 0014 hardens admin-status checks,
proposal transitions and concurrent admin changes. All
tables have RLS enabled; the policy matrix is
in `docs/SECURITY.md` and enforced tests live in `supabase/tests/`.

## Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | 1:1 extension of `auth.users`; role, profile fields, client company fields, account `status` | `role` enum; `is_verified`/`role`/`status` not user-writable via RLS; signup metadata can only set `freelancer` (else `client`) — never `admin` |
| `categories` | Gig/project taxonomy (tree via `parent_id`) | `slug` unique |
| `skills` | Skill taxonomy | `name`/`slug` unique |
| `freelancer_skills` | Freelancer ↔ skill | PK composite |
| `gigs` | Service listings | title 8–120, description 50–10000, price > 0; full-text GIN index; `avg_rating`/`review_count` trigger-maintained; `updated_at` used for optimistic concurrency |
| `gig_packages` | Basic/standard/premium tiers per gig | `unique (gig_id, tier)`; price > 0; basic tier required for `active` (enforced in RPCs) |
| `gig_skills` (0006) | Gig ↔ skill tags (max 10 per gig, enforced in `create_gig`/`update_gig`) | PK `(gig_id, skill_id)`; owner-scoped RLS via parent gig |
| `portfolio_items` | Freelancer work samples | ordered by `display_order` |
| `projects` | Client briefs | budget range check |
| `proposals` | Freelancer bids | `unique (project_id, freelancer_id)`; status transitions policy-enforced |
| `orders` | Hiring transactions | amount > 0; status enum; writes via API only |
| `order_deliverables` | Files/messages per delivery | order-scoped |
| `reviews` | Ratings for completed orders | rating 1–5; `unique (order_id, author_id)`; participant-of-completed-order policy |
| `conversations` / `conversation_participants` / `messages` | Messaging | participants-only RLS; messages immutable |
| `notifications` | In-app notifications | user-scoped; only `read_at` user-writable |
| `disputes` / `dispute_evidence` | Dispute workflow + attachments | evidence insert by participants only |
| `payments` | Razorpay transaction ledger | `provider_ref` unique; service-role writes |
| `payouts` | Freelancer earnings out | status enum; freelancer read-only |
| `refunds` | Refund ledger | linked to payment + order |
| `saved_gigs` / `saved_freelancers` | Favourites | PK composite; owner-only; no self-save |
| `profile_education` | Freelancer education entries | owner-writable, publicly readable; year range check |
| `reports` | Trust & safety queue | entity_type check; reporter sees own; admin moderates |
| `audit_logs` | Administrative action trail | admin read-only |

## Enums

`user_role`, `gig_status`, `project_status`, `proposal_status`, `order_status`,
`payment_status`, `payout_status`, `refund_status`, `dispute_status`, `report_status`.

## Triggers

- `on_auth_user_created` → creates `profiles` row (SECURITY DEFINER).
- `set_updated_at` on mutable tables.
- `prevent_role_change` → role changes only by service role / owner / superuser.
- `refresh_gig_rating` (SECURITY DEFINER) → maintains gig rating aggregates.

## Privileged RPCs (migrations 0006–0007)

All five write RPCs are `SECURITY DEFINER` with `set search_path = ''` and fully
qualified object references; `EXECUTE` is revoked from `public`/`anon`/`authenticated`
and granted only to `service_role` (the API's key — never the frontend's):

| RPC | Purpose | Transactional guarantees |
|---|---|---|
| `create_gig(p_owner, p_payload)` | Gig + packages + skills in one statement | Atomic; slug derived from title; basic-tier + price-sync on create |
| `replace_gig_packages(p_owner, p_gig_id, p_packages)` | Full package-set replacement | Atomic delete+insert; recomputes `price_cents` from basic tier; rejects empty set |
| `set_gig_status(p_owner, p_gig_id, p_new, p_expected_updated_at)` | `draft/paused → active`, `active → paused/removed` | `active` requires ≥ 1 package (`NO_PACKAGES`); invalid transitions raise `INVALID_TRANSITION`; `expected_updated_at` mismatch → 40001 `CONCURRENT_UPDATE` (optimistic locking) |
| `update_gig(p_owner, p_gig_id, p_fields, p_skill_ids, p_expected_updated_at)` | Whitelisted gig fields + skill associations atomically | Single-row `UPDATE` + skill replacement inside one transaction; status/price/slug/aggregates not updatable; optimistic locking as above |
| `save_gig(p_user_id, p_gig_id)` (0007) | Atomic race-safe gig save | Single `INSERT ... SELECT` with `FOR SHARE` serialization against concurrent status changes; idempotent; inactive or missing gig → `GIG_NOT_FOUND` |

`search_gigs(...)` is `SECURITY INVOKER` (RLS applies to the invoking role; the API's
service-role client has BYPASSRLS, so on the API path the function's own
`status = 'active'` filter is the binding restriction), active-gigs only, with
whitelisted dynamic `ORDER BY` (`relevance`/`newest`/`price_asc`/`price_desc`/`rating`),
`count(*) over ()` for exact totals and offset pagination (page ≤ 100, page_size ≤ 48).
A page beyond the last result returns zero rows (the count window only materializes on
returned rows); the API store recovers the exact total with one count-only call in that
case.

Error mapping lives in `apps/api/src/services/gigs.ts` (`mapGigRpcError`): 404
`GIG_NOT_FOUND`, 403 `FORBIDDEN`, 409 `CONCURRENT_UPDATE`, 422 `NO_PACKAGES` /
`INVALID_TRANSITION` / `VALIDATION`.

## Privileged RPCs (migration 0010 — orders & messaging)

Same hardening pattern as 0006–0009 (`SECURITY DEFINER`, `search_path = ''`,
`EXECUTE` granted to `service_role` only). Ownership and state are validated inside
each function; order transitions take a row lock plus optimistic concurrency.

| RPC | Purpose | Guarantees |
|---|---|---|
| `create_order(p_client, p_gig_id, p_package_id)` | Order placement from an active gig package | Amount derived server-side from the package price (never client-supplied); `platform_fee_cents = 0` until Phase 8; client must be active and not the gig owner; gig must be `active`; notifies the freelancer |
| `transition_order(p_actor, p_order_id, p_action, p_expected_updated_at)` | The only writer of order status | Row-locked with optimistic locking (`CONCURRENT_UPDATE`); actor-restricted (`start`/`accept` → client, `deliver` → freelancer, `cancel`/`dispute` → either); writes the matching timestamp; invalid transitions raise `INVALID_TRANSITION`; notifies the counterparty |
| `add_deliverable(p_freelancer, p_order_id, p_file_path, p_note)` | Deliverable on an in-progress/delivered order | Freelancer-owned orders only; row lock; notifies the client |
| `start_conversation(p_user, p_other)` | Get-or-create a two-person conversation | Idempotent (returns `created: false` on reuse); rejects self-conversations; other user must exist and be active |
| `send_message(p_sender, p_conversation_id, p_body)` | Participant-checked message send | Updates `conversations.last_message_at`; notifies the other participant |

Non-participants receive `ORDER_NOT_FOUND` / `CONVERSATION_NOT_FOUND` (existence is
not leaked). Error mapping lives in `apps/api/src/services/orders.ts`
(`mapOrderRpcError`) and `apps/api/src/services/messaging.ts`
(`mapMessagingRpcError`).

## Privileged RPCs (migration 0012 — admin & analytics)

Same hardening pattern as 0010 (`SECURITY DEFINER`, `search_path = ''`, `EXECUTE`
granted to `service_role` only). Migration 0012 adds no tables.

| RPC | Purpose | Guarantees |
|---|---|---|
| `admin_update_user(p_admin, p_user, p_role, p_status, p_is_verified)` | Admin user management | Active admin only; at least one field required; row and transaction advisory locks; admins cannot demote/deactivate themselves or remove the last active admin, including concurrent attempts; writes an `admin.user_updated` audit log with before/after details |
| `admin_metrics(p_admin)` | Platform metrics | Active admin only; returns user, gig, project, order, review and open trust-item counts |

Admin profile and audit-log listing use the service-role client with the same admin
route guard (`apps/api/src/routes/admin.ts`). Error mapping lives in
`apps/api/src/services/admin.ts` (`mapAdminRpcError`).

## Privileged RPCs (migration 0011 — reviews, disputes & trust & safety)

Same hardening pattern as 0010 (`SECURITY DEFINER`, `search_path = ''`, `EXECUTE`
granted to `service_role` only). Migration 0011 adds no tables; it adds
`disputes.order_status_before` and `disputes.resolved_by` so dispute resolution can
restore the pre-dispute order state and record the admin actor.

| RPC | Purpose | Guarantees |
|---|---|---|
| `create_review(p_author, p_order_id, p_rating, p_comment)` | Review a completed order | Participant-of-completed-order only; rating 1–5; duplicate `(order_id, author_id)` → `REVIEW_EXISTS`; the existing trigger refreshes gig `avg_rating`/`review_count`; notifies the counterparty |
| `open_dispute(p_actor, p_order_id, p_reason)` | Open a dispute | Participant only; in-progress/delivered orders only; stores `order_status_before`, marks the order `disputed`; active duplicate → `DISPUTE_EXISTS`; notifies the counterparty |
| `add_dispute_evidence(p_user, p_dispute_id, p_file_path, p_note)` | Attach evidence to a dispute | Order participant only; active disputes only |
| `resolve_dispute(p_admin, p_dispute_id, p_outcome, p_resolution)` | Admin dispute resolution | Admin only; `resolved` completes the order, `rejected` restores `order_status_before`; writes `resolved_at`/`resolved_by`; notifies both parties |
| `create_report(p_reporter, p_entity_type, p_entity_id, p_reason, p_details)` | File a trust & safety report | Active reporter only; validates the entity exists (`ENTITY_NOT_FOUND` otherwise) |
| `moderate_report(p_admin, p_report_id, p_status)` | Moderate a report | Admin only; `reviewing`/`actioned`/`dismissed`; terminal reports cannot be reopened; sets `resolved_by`; notifies the reporter |
| `remove_review(p_admin, p_review_id, p_reason)` | Moderate a review | Admin only; deletes the review (trigger refreshes gig aggregates); notifies the author |

Error mapping lives in `apps/api/src/services/trust.ts` (`mapTrustRpcError`).

## Direct Supabase write hardening (migration 0013)

The API's service-role write paths and RPC contracts are unchanged. Direct authenticated
writes now require active accounts and matching roles for project/proposal operations.
Project inserts are limited to active clients; project content updates cannot change
status, ownership, slug or the proposal hiring handoff fields. Proposals can be created
only by active freelancers for open projects. Own-profile updates and dispute evidence
inserts are denied to suspended/deactivated accounts; evidence can only be added to an
active dispute.

## Indexes added in 0006

- `idx_gigs_active_created (created_at desc) where status='active'`
- `idx_gigs_active_price (price_cents) where status='active'`
- `idx_gigs_active_rating (avg_rating desc nulls last, review_count desc) where status='active'` — key order matches the rating sort exactly
- `idx_gig_skills_skill (skill_id)`
- `idx_saved_gigs_user (user_id, created_at desc)`

Execution plans for every sort shape plus full-text search are asserted in the test
suite (`P4: search plan shapes`) under `enable_seqscan = off`, and benchmarked with
`EXPLAIN (ANALYZE, BUFFERS)` on 1,121 active gigs (all shapes index-backed, 0.1–1.2 ms).

## Conventions

- `uuid` PKs (`gen_random_uuid()`), `timestamptz` timestamps (UTC).
- Money as `integer cents` (INR paise) — never floats.
- Migrations are append-only; destructive changes require a new migration and approval.
