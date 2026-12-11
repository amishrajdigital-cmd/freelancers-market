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
| Auth & accounts (register, login, sessions, reset, roles) | **[Planned]** | Middleware + role model shipped in Phase 2; Supabase Auth wiring needs project credentials |
| Freelancer profiles (skills, portfolio, rates, availability) | **[Partial]** | Schema + RLS done (profiles, portfolio_items, freelancer_skills); API/UI pending |
| Client profiles (company info, orders, reviews) | **[Partial]** | Schema columns shipped; API/UI pending |
| Marketplace / gigs (packages, search, filters, favourites) | **[Partial]** | gigs + gig_packages + saved_gigs schema done; API/UI pending |
| Projects & proposals | **[Partial]** | Schema + hardened RLS done; API/UI pending |
| Orders & deliverables | **[Partial]** | Schema + state enum done; lifecycle API pending |
| Messaging & notifications | **[Partial]** | Schema + participant RLS done; API/UI pending |
| Reviews & ratings | **[Partial]** | Completed-order-only policy shipped + tested; API pending |
| Payments (Razorpay, INR) | **[Planned]** | Provider-agnostic payments/payouts/refunds schema; blocked on Razorpay Route eligibility + credentials |
| Admin dashboard | **[Planned]** | Schema for moderation (reports, audit_logs) done; UI/API pending |
| Search & discovery | **[Planned]** | Full-text index on gigs shipped; API pending |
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
