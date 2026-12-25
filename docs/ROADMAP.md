# Roadmap & Status

Phases with completion classification. Phases 0–6 are merged into `main`. Phase 7 is
open in PR #11 and Phase 9 is open in PR #12; neither is merged. PR #12 reads the
reviews, reports and disputes introduced by PR #11, so Phase 9 must integrate on top
of Phase 7. Changes reach `main` only through approved merges.

| PR | Phase | Status |
|---|---|---|
| #11 | 7 — Reviews, disputes, reports and moderation | Open; CI green on the reviewed head |
| #12 | 9 — Admin users, metrics and audit logs | Open; combined with Phase 7; migration 0014 added locally; new-head CI rerun required |

| Phase | Scope | Status |
|---|---|---|
| 0 — Audit & foundation | Repo audit, monorepo, CI, baseline schema/API/web, docs (PRs #1–#2) | ✅ Completed and tested |
| 1 — Security hardening | All 7 review findings fixed; full RLS audit; executable policy suite (PR #3) | ✅ Completed and tested |
| 2 — DB & backend foundation | Schema completion (+8 tables → 25 at delivery; 27 today after migrations 0001–0008), profile enrichment, financial/moderation tables, logging, auth middleware, rate limits, `/me`, decision log, doc set (PR #4) | ✅ Completed and tested |
| 3 — Auth & profiles | Auth endpoints (register/login/refresh/logout/forgot/reset), account status, profile CRUD + completion, education/portfolio/skills APIs, full auth + onboarding + dashboard + settings UI (PR #5) | ✅ Completed and tested at API level; **live behavior unverified** until Supabase credentials exist — frontend flows are wired but unexercised end-to-end |
| 4 — Marketplace | Gig CRUD via 4 privileged RPCs (atomic packages, basic-tier-for-active invariant, optimistic locking), `search_gigs` (FTS + filters + 4 sorts + offset pagination), saved gigs, freelancer discovery; explore/detail/manage/create/edit/saved UI (PR #6). Saved freelancers delivered in Phase 5 (API + UI) | ✅ Completed and tested at DB + API level (158/158 DB assertions incl. sort-order, pagination, plan-shape and atomic-save concurrency suites; 142/142 API tests incl. the Phase 5 projects/proposals suite; EXPLAIN evidence on 1,121 seeded gigs); **live behavior unverified** until Supabase credentials exist |
| 5 — Projects & proposals | Briefs, proposals, hiring flow | ✅ Completed and tested at DB + API level (migration 0009's 8 privileged RPCs + `search_projects`, 16 API routes, 142 API tests at delivery, full UI). **Live behavior unverified** until Supabase credentials exist |
| 6 — Orders & messaging | Order lifecycle with locking, deliverables, conversations, notifications | ✅ Completed and tested at API level (migration 0010: 5 privileged RPCs with row locks + optimistic concurrency and counterparty notifications; 5 API route groups; 185/185 API tests including the 43 new order/messaging tests; UI: order list + detail with lifecycle actions + deliverables, conversations, notifications, gig ordering flow). **Live behavior unverified** until Supabase credentials exist |
| 7 — Reviews & trust | Ratings, reports, disputes + evidence, admin moderation (migration 0011 RPCs, API routes, order UI + admin queue) | ✅ Implemented in open PR #11; included in the locally validated Phase 7/9 integration (API 215/215; DB 200/200 plus concurrency checks); **live behavior unverified** until Supabase credentials exist |
| 8 — Payments | Razorpay integration (test mode → live), webhooks, refunds, payouts | ⛔ Blocked: requires a Razorpay account, credentials and Route eligibility verification; no payment implementation exists yet |
| 9 — Admin & analytics | Admin user management (role/status/verification), platform metrics, audit logs, admin dashboard | ✅ Implemented in open PR #12; migration 0012 follows Phase 7 because it reads Phase 7 tables. Migration 0014 adds active-admin RLS gating and serializes final-admin changes. Local API, DB security, lint, typecheck and build checks pass; rerun GitHub CI on the updated PR head before merge. **Live behavior unverified** until Supabase credentials exist |
| 10 — UI/UX & performance | Full responsive design system, a11y, SEO, sitemaps | ⏳ Partial: landing, brand system, marketplace pages done |
| 11 — Final QA & launch | E2E suite, security audit, deployment runbooks | ⏳ Not started |

## Sequencing note

Phases 3–7 and 9 require a configured Supabase project (credentials) for live behavior.
Phase 8 remains blocked on Razorpay account access and Route eligibility (ADR-005); no
payment code or webhook surface is present. Phase 9 must follow Phase 7 because its
metrics query reviews, reports and disputes.
