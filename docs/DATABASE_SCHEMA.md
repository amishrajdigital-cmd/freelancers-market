# Database Schema

PostgreSQL (Supabase). Migrations live in `supabase/migrations/`, applied in order.
**24 tables** after migration 0005. All tables have RLS enabled; the policy matrix is
in `docs/SECURITY.md` and enforced tests live in `supabase/tests/`.

## Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | 1:1 extension of `auth.users`; role, profile fields, client company fields, account `status` | `role` enum; `is_verified`/`role`/`status` not user-writable via RLS; signup metadata can only set `freelancer` (else `client`) — never `admin` |
| `categories` | Gig/project taxonomy (tree via `parent_id`) | `slug` unique |
| `skills` | Skill taxonomy | `name`/`slug` unique |
| `freelancer_skills` | Freelancer ↔ skill | PK composite |
| `gigs` | Service listings | title 8–120, description 50–10000, price > 0; full-text GIN index; `avg_rating`/`review_count` trigger-maintained |
| `gig_packages` | Basic/standard/premium tiers per gig | `unique (gig_id, tier)`; price > 0 |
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

## Conventions

- `uuid` PKs (`gen_random_uuid()`), `timestamptz` timestamps (UTC).
- Money as `integer cents` (INR paise) — never floats.
- Migrations are append-only; destructive changes require a new migration and approval.
