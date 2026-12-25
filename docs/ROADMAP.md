# Roadmap & Status

Phases with completion classification. Nothing is marked done unless implemented **and**
tested. PRs #1–#9 are merged into `main`; `main` receives changes only via approved
merges. The PR stack was sequential (#1→main, #2→#1's branch, …); later phases
(#7–#9) merged out of sequence per their scope.

| PR | Phase | Status |
|---|---|---|
| #1 | 0 — Audit & blueprint | Open draft (docs) |
| #2 | 0 — Foundation (monorepo, CI, baseline schema/API/web) | Open draft |
| #3 | 1 — Security hardening (RLS audit + executable policy suite) | Open draft |
| #4 | 2 — Schema completion (+8 tables → 25 at delivery; 27 today), backend foundation, docs | Open draft |
| #5 | 3 — Auth & profiles (Supabase Auth, profile API + UI) | Open draft; CI green on head `cc26776` |
| #6 | 4 — Marketplace (gig RPCs, search, discovery, saved gigs, UI) | Open draft; CI green on head `dc702a8` |

| Phase | Scope | Status |
|---|---|---|
| 0 — Audit & foundation | Repo audit, monorepo, CI, baseline schema/API/web, docs (PRs #1–#2) | ✅ Completed and tested |
| 1 — Security hardening | All 7 review findings fixed; full RLS audit; executable policy suite (PR #3) | ✅ Completed and tested |
| 2 — DB & backend foundation | Schema completion (+8 tables → 25 at delivery; 27 today after migrations 0001–0008), profile enrichment, financial/moderation tables, logging, auth middleware, rate limits, `/me`, decision log, doc set (PR #4) | ✅ Completed and tested |
| 3 — Auth & profiles | Auth endpoints (register/login/refresh/logout/forgot/reset), account status, profile CRUD + completion, education/portfolio/skills APIs, full auth + onboarding + dashboard + settings UI (PR #5) | ✅ Completed and tested at API level; **live behavior unverified** until Supabase credentials exist — frontend flows are wired but unexercised end-to-end |
| 4 — Marketplace | Gig CRUD via 4 privileged RPCs (atomic packages, basic-tier-for-active invariant, optimistic locking), `search_gigs` (FTS + filters + 4 sorts + offset pagination), saved gigs, freelancer discovery; explore/detail/manage/create/edit/saved UI (PR #6). Saved freelancers delivered in Phase 5 (API + UI) | ✅ Completed and tested at DB + API level (158/158 DB assertions incl. sort-order, pagination, plan-shape and atomic-save concurrency suites; 142/142 API tests incl. the Phase 5 projects/proposals suite; EXPLAIN evidence on 1,121 seeded gigs); **live behavior unverified** until Supabase credentials exist |
| 5 — Projects & proposals | Briefs, proposals, hiring flow | ✅ Completed and tested at DB + API level (migration 0009's 8 privileged RPCs + `search_projects`, 16 API routes, 142 API tests at delivery, full UI). **Live behavior unverified** until Supabase credentials exist |
| 6 — Orders & messaging | Order lifecycle with locking, deliverables, conversations, notifications | ✅ Completed and tested at API level (migration 0010: 5 privileged RPCs with row locks + optimistic concurrency and counterparty notifications; 5 API routes groups; 185/185 API tests including the 43 new order/messaging tests; UI: order list + detail with lifecycle actions + deliverables, conversations, notifications, gig ordering flow). **Live behavior unverified** until Supabase credentials exist; DB security suite not yet extended for 0010 (needs local Postgres) |
| 7 — Reviews & trust | Ratings, reports, disputes, moderation | ⏳ Not started (schema + policies ready) |
| 8 — Payments | Razorpay integration (test mode → live), webhooks, refunds, payouts | ⛔ Blocked by external dependency: Razorpay account + Route eligibility verification |
| 9 — Admin & analytics | Admin user management (role/status/verification), platform metrics, audit logs, admin dashboard | ✅ Completed and tested at API level (11 new API tests; 196/196 overall; lint/typecheck/build green). DB security suite extended for 0012 (execution requires local Postgres); **live behavior unverified** until Supabase credentials exist |
| 10 — UI/UX & performance | Full responsive design system, a11y, SEO, sitemaps | ⏳ Partial: landing, brand system, marketplace pages done |
| 11 — Final QA & launch | E2E suite, security audit, deployment runbooks | ⏳ Not started |

## Sequencing note

Phases 3–7 require a configured Supabase project (credentials) for live behavior; all
schema/policy/middleware groundwork is intentionally completed first so those phases are
integration-only once credentials exist. Payments remain last before launch because of
the external eligibility dependency (ADR-005).
