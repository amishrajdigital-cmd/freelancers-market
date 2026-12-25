# Product Requirements — Freelancers Market

Status labels used throughout: **[Done]** implemented and tested · **[Partial]** started ·
**[Planned]** designed, not built · **[Blocked]** needs external dependency.

## Product

A professional freelance marketplace for India first, architecture-ready for
international expansion. Clients discover freelancers, publish projects, receive
proposals, hire, manage orders, communicate, pay, and review. Freelancers build
professional profiles, publish services, find work, and get paid.

Differentiators: transparency (clear pricing and order states), trust (verified reviews
only from completed orders, moderation, disputes), usability (simple flows, no fake
scarcity or dark patterns).

## Modules

| Module | Status | Notes |
|---|---|---|
| Auth & accounts (register, login, sessions, reset, roles) | **[Done]** (API-level) | Supabase Auth wiring, account-status enforcement, full auth UI; **live Supabase behavior unverified** until project credentials exist |
| Freelancer profiles (skills, portfolio, rates, availability) | **[Done]** (API-level) | Schema + RLS + API + onboarding/settings UI; live verification pending credentials |
| Client profiles (company info, orders, reviews) | **[Partial]** | Profile fields shipped + editable; orders/reviews are Phase 6–7 |
| Marketplace / gigs (packages, search, filters, favourites) | **[Done]** (API-level) | Privileged-RPC gig CRUD, packages, saved gigs, gig management UI; live verification pending credentials. Saved freelancers deferred (Phase 5) |
| Projects & proposals | **[Partial]** | Schema + hardened RLS done; API/UI pending (Phase 5) |
| Orders & deliverables | **[Partial]** | Schema + state enum done; lifecycle API pending (Phase 6) |
| Messaging & notifications | **[Partial]** | Schema + participant RLS done; API/UI pending (Phase 6) |
| Reviews & ratings | **[Partial]** | Completed-order-only policy shipped + tested; API pending (Phase 7) |
| Payments (Razorpay, INR) | **[Planned]** | Provider-agnostic payments/payouts/refunds schema; blocked on Razorpay Route eligibility + credentials |
| Admin dashboard | **[Done]** (API-level) | Admin user management, platform metrics, audit logs and dashboard (Phase 9); moderation UI pending Phase 7 |
| Search & discovery (gigs + freelancers) | **[Done]** (API-level) | Full-text search, filters, 4 sort modes, pagination, freelancer discovery — tested incl. query plans; live verification pending credentials |
| Trust & safety (reports, disputes) | **[Partial]** | reports + disputes + dispute_evidence schema + RLS done |

## Non-functional requirements

- Security: RLS on every table, least-privilege grants, protected fields, tested
  policies (see `docs/SECURITY.md`).
- Performance: pagination everywhere, DB indexes, no full-table client loads.
- Compliance readiness: INR-first payments, GST-aware fee records, ToS/Privacy pages.
- No fabricated marketplace data (no fake testimonials/counts anywhere in the UI).

## Out of scope (initial release)

Native mobile apps, multi-currency payouts, AI matching, escrow beyond provider
capabilities.
