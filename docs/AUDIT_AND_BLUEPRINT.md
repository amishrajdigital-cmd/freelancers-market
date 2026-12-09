# freelancers-market — Audit Report & Production Blueprint

> Status: **Planning** — no implementation has been approved yet.
> Stack targets: Node.js + Express (API) · Supabase (Postgres, Auth, Storage) · modern responsive frontend.

---

## 1. Repository Audit (current state)

| Check | Result |
|---|---|
| Commits / branches | 1 commit (`Initial commit`), single `main` branch |
| Backend code | **None** — no `package.json`, no Express app |
| Frontend code | **None** |
| Database | **None** — no Supabase config, migrations, or schema |
| Auth / roles | **None** |
| CI / tooling | **None** — no lint, tests, or workflows |
| Docs | `README.md` contains only the project title; MIT `LICENSE` present |
| Secrets exposure | None (nothing to leak — also nothing configured) |

**Conclusion:** This is a greenfield project. There is no existing code to preserve, so the
"do not overwrite working code" constraint is trivially satisfied. Everything below is the
design for what will be built, pending approval.

---

## 2. Target Architecture

```
┌─────────────────────────┐        ┌──────────────────────────────┐
│  Frontend (Next.js 14+  │  HTTP  │  Express API (Node 20 LTS)   │
│  App Router, TS,        │──────▶ │  - REST /api/v1              │
│  Tailwind CSS)          │        │  - Zod request validation    │
│  - Server-rendered      │        │  - JWT verification (Supabase│
│    public gig pages     │        │    JWKS) via middleware      │
│  - Client auth via      │        │  - RBAC guards               │
│    Supabase JS SDK      │        │  - Rate limiting, helmet,    │
│                         │        │    CORS allow-list           │
└────────────┬────────────┘        └───────────────┬──────────────┘
             │  (direct SDK calls only for         │ service-role key
             │   auth session + realtime;          ▼ (never to client)
             │   all writes go through API)  ┌──────────────────────┐
             └──────────────────────────────▶│  Supabase            │
                                             │  - Postgres + RLS    │
                                             │  - Auth (email/OAuth)│
                                             │  - Storage (files)   │
                                             │  - Edge functions    │
                                             └──────────────────────┘
```

**Key decisions**

1. **All writes flow through the Express API.** The frontend uses the Supabase JS SDK only
   for session management (and optionally realtime). This keeps business rules, audit
   logging, and payment logic in one auditable place, instead of scattered across RLS
   policies alone.
2. **RLS is still enabled on every table** as defense-in-depth, even though the API uses
   the service-role key server-side.
3. **Frontend framework:** Next.js (App Router) is recommended over a plain Vite SPA
   because marketplace gig/profile pages need SEO and fast first paint. A Vite + React SPA
   is acceptable if you want zero SSR complexity — confirm preference before scaffolding.
4. **Monorepo layout** (single repo, two deployables):

```
freelancers-market/
├── apps/
│   ├── api/            # Express + TS
│   │   ├── src/routes/ src/middleware/ src/services/ src/db/
│   │   └── tests/
│   └── web/            # Next.js + TS + Tailwind
├── supabase/
│   ├── migrations/     # versioned SQL migrations
│   └── seed.sql
├── .github/workflows/  # lint, typecheck, test, build
└── docs/               # this document, ADRs, API reference
```

---

## 3. Database Schema (Supabase / Postgres)

**17 tables** in total — all with `id uuid default gen_random_uuid() primary key`,
`created_at timestamptz default now()`, `updated_at timestamptz default now()` (where mutable).

| Table | Purpose | Notable columns |
|---|---|---|
| `profiles` | Extends `auth.users` (1:1, trigger-created) | `role` (`client` \| `freelancer` \| `admin`), `full_name`, `avatar_url`, `bio`, `hourly_rate`, `is_verified` |
| `skills` | Normalized taxonomy | `name unique` |
| `freelancer_skills` | Join table | PK `(freelancer_id, skill_id)` |
| `gigs` | Service listings posted by freelancers | `freelancer_id FK`, `title`, `slug unique`, `description`, `price_cents`, `delivery_days`, `status` (`draft`/`active`/`paused`/`removed`), `category_id` |
| `categories` | Gig categories (tree via `parent_id`) | `name`, `slug`, `parent_id` |
| `projects` | Jobs posted by clients (briefs) | `client_id FK`, `title`, `budget_cents`, `status` (`open`/`closed`) |
| `proposals` | Freelancer bids on projects | `project_id`, `freelancer_id`, `cover_letter`, `bid_cents`, unique `(project_id, freelancer_id)` |
| `orders` | Transaction for a gig | `gig_id`, `client_id`, `status` (`pending`/`in_progress`/`delivered`/`completed`/`disputed`/`cancelled`), `amount_cents`, `platform_fee_cents` |
| `order_deliverables` | Files/messages per delivery | `order_id`, `file_path`, `note` |
| `reviews` | Post-order ratings | `order_id`, `author_id`, `rating 1-5 CHECK`, `comment`, unique `(order_id, author_id)` |
| `conversations` | Messaging thread container | `last_message_at` |
| `conversation_participants` | Conversation membership | PK `(conversation_id, user_id)` |
| `messages` | Chat messages (immutable once sent) | `conversation_id`, `sender_id`, `body` |
| `notifications` | In-app notifications | `user_id`, `type`, `payload jsonb`, `read_at` |
| `disputes` | Order disputes | `order_id`, `opened_by`, `resolution`, `status` |
| `payments` | Ledger (Razorpay refs) | `order_id`, `provider`, `provider_ref unique`, `status` |
| `audit_logs` | Administrative action trail | `actor_id`, `action`, `entity_type`, `entity_id`, `details jsonb` |

Count: profiles, categories, skills, freelancer_skills, gigs, projects, proposals, orders,
order_deliverables, reviews, conversations, conversation_participants, messages,
notifications, disputes, payments, audit_logs = **17 tables**.

**Row Level Security (every table; hardened in migration 0003):**
- `profiles`: users read all, update own row — `role` and `is_verified` are protected by
  column-level grants and a trigger; changes go through the API (service role).
- `gigs`: public read when `status='active'`; owner edits listing fields only —
  `avg_rating`/`review_count` are maintained exclusively by the rating trigger.
- `orders`/`payments`/`disputes`: readable only by the two participants or admins;
  writes only via the API.
- `reviews`: insert only by a participant of a **completed** order, one per author.
- `proposals`: freelancer can only withdraw (pending ↔ withdrawn); only the project's
  client can accept/reject; bid and cover letter are not updatable by either side.
- `messages`: participants of the conversation only; immutable once sent.
- All FKs indexed; `slug`, `status`, and FK columns get indexes for common queries.

**Triggers:**
- `on_auth_user_created` → insert `profiles` row.
- `updated_at` auto-touch trigger (shared function).
- Aggregated rating materialized on `gigs` (avg rating, count) updated by trigger, to
  avoid expensive per-page aggregates.

---

## 4. Authentication & Roles

- **Supabase Auth**: email+password at launch; Google/GitHub OAuth enabled behind a flag.
  Email confirmation required. Password min length 8 + haveibeenpwned check.
- **Session**: frontend holds the Supabase JWT (access ~1h + refresh token). Express
  middleware verifies the JWT against Supabase's JWKS endpoint — never trusting
  client-supplied user IDs.
- **Roles** (stored on `profiles.role`, enforced in API guards *and* RLS):
  - `client` — post projects, fund orders, review, message.
  - `freelancer` — create gigs, send proposals, deliver work, withdraw earnings.
  - `admin` — moderation: approve/remove gigs, resolve disputes, manage users.
- **Authorization matrix** documented per endpoint in `docs/api.md` before implementation.
- **Admin bootstrap**: first admin promoted manually via SQL/CLI; admin routes require
  `role='admin'` checked server-side.

---

## 5. Security Checklist (build-time requirements)

1. Input validation with Zod on every route; parameterized queries only (Supabase client).
2. `helmet`, strict CORS allow-list, `express-rate-limit` (stricter bucket on auth routes).
3. Supabase keys: anon key only in frontend env; **service-role key only in API env**,
   never committed, loaded via platform secrets.
4. File uploads (avatars, deliverables): size/type allow-list, virus-scan hook later,
   signed URLs for delivery files — never public buckets for deliverables.
5. Payments: server-side only; client can never set order amounts. Idempotency keys on
   payment endpoints.
6. Audit log table for admin actions and payment events.
7. Secrets scanning + `npm audit` + Dependabot in CI; Docker images pinned & non-root.
8. GDPR basics: account deletion flow, data export.

---

## 6. Feature Matrix

**MVP (Phase 1–3)**
- Auth (email), profiles, freelancer portfolio
- Gigs CRUD + public marketplace browsing with search/filter by category, price, rating
- Projects (briefs) + proposals
- Orders with status lifecycle + file deliverables
- Reviews (verified-purchase only: completed order)
- Basic messaging, notifications
- Admin: user list, gig moderation

**Post-MVP (Phase 4–5)**
- Real payments (Stripe Connect escrow-style flow), payouts, platform fee
- Dispute resolution workflow
- OAuth providers, 2FA for admins
- Search relevance (Postgres full-text → later Meilisearch/Algolia)
- Email notifications (Resend/Supabase), webhooks
- Analytics dashboards (earnings, conversion)
- Mobile-responsive PWA polish, i18n

**Missing from any marketplace MVP unless planned (flagged now):**
escrow/payment handling, tax/invoice data, content moderation tooling, abuse/rate
protection on messaging, and ToS/Privacy pages.

---

## 7. Prioritized Development Roadmap

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 — Foundation** | Monorepo scaffolding, TS configs, ESLint/Prettier, CI pipeline, Supabase project + migrations 001–010, health-check endpoint | CI green; `supabase db reset` reproducible; API boots |
| **1 — Auth & Profiles** | Supabase Auth wiring, JWT middleware, profiles CRUD, avatar upload, role guards | Register/login/refresh/logout tested; unauthorized access blocked in tests |
| **2 — Marketplace Core** | Categories, gigs CRUD + public listing/search, projects, proposals | E2E: freelancer publishes gig, client browses & invites |
| **3 — Transactions (manual)** | Orders lifecycle, deliverables, reviews, messaging, notifications | E2E: order placed → delivered → reviewed; unit tests ≥ 70% on services |
| **4 — Payments** | Stripe Connect integration, escrow hold/release, platform fee, payouts, invoices | Payment flows in Stripe test mode pass; webhook idempotency tested |
| **5 — Trust & Scale** | Disputes, admin dashboard, moderation, rate limiting hardening, full-text search, email notifications, load test | Security review checklist (§5) fully checked; p95 API < 300 ms at target load |
| **6 — Launch** | SEO (SSR gig pages, sitemaps), PWA polish, monitoring (Sentry + uptime), backup/DR plan, runbooks | Production deploy; smoke tests; on-call docs |

**Suggested build order within each phase:** migrations → service layer → routes + tests →
frontend screens → e2e test.

---

## 8. Open Questions (blockers before scaffolding)

1. **Frontend framework:** Next.js (recommended) or Vite + React SPA?
2. **Payments provider:** Stripe (recommended) or PayPal/Razorpay? Availability in your
   country matters for payouts.
3. **Is Supabase project already created?** If yes, I'll need the project URL (anon key
   stays in your env; never pasted into chat).
4. Any existing design/branding assets, or should UI follow a clean Tailwind default?
