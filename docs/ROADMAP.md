# Roadmap & Status

Phases with completion classification. Nothing is marked done unless implemented **and**
tested. Current state reflects PRs #1–#4 (main receives changes only via approved merges).

| Phase | Scope | Status |
|---|---|---|
| 0 — Audit & foundation | Repo audit, monorepo, CI, baseline schema/API/web, docs | ✅ Completed and tested (PR #2) |
| 1 — Security hardening | All 7 review findings fixed; full RLS audit; executable policy suite | ✅ Completed and tested (PR #3, 43/43 assertions) |
| 2 — DB & backend foundation | Schema completion (23 tables), profile enrichment, financial/moderation tables, logging, auth middleware, rate limits, `/me`, decision log, doc set | ✅ Completed and tested (PR #4) |
| 3 — Auth & profiles | Auth endpoints (register/login/refresh/logout/forgot/reset), account status, profile CRUD + completion, education/portfolio/skills APIs, full auth + onboarding + dashboard + settings UI | ✅ Completed and tested at API level (PR #5); **live behavior unverified** until Supabase credentials exist — frontend flows are wired but unexercised end-to-end |
| 4 — Marketplace | Gig CRUD via 4 privileged RPCs (atomic packages, basic-tier-for-active invariant, optimistic locking), `search_gigs` (FTS + filters + 4 sorts + offset pagination), saved gigs, freelancer discovery; explore/detail/manage/create/edit/saved UI. **Deferred:** saved freelancers — table + RLS exist, but no API endpoints or UI yet (tracked for Phase 5) | ✅ Completed and tested at DB + API level (PR #6: 117/117 DB assertions incl. sort-order + plan-shape suites, 93/93 API tests, EXPLAIN evidence on 1,121 seeded gigs); **live behavior unverified** until Supabase credentials exist |
| 5 — Projects & proposals | Briefs, proposals, hiring flow | ⏳ Not started (schema + hardened policies ready) |
| 6 — Orders & messaging | Order lifecycle with locking, deliverables, conversations, notifications | ⏳ Not started (schema ready) |
| 7 — Reviews & trust | Ratings, reports, disputes, moderation | ⏳ Not started (schema + policies ready) |
| 8 — Payments | Razorpay integration (test mode → live), webhooks, refunds, payouts | ⛔ Blocked by external dependency: Razorpay account + Route eligibility verification |
| 9 — Admin & analytics | Admin dashboard, audit logs, metrics | ⏳ Not started |
| 10 — UI/UX & performance | Full responsive design system, a11y, SEO, sitemaps | ⏳ Partial: landing + brand system done |
| 11 — Final QA & launch | E2E suite, security audit, deployment runbooks | ⏳ Not started |

## Sequencing note

Phases 3–7 require a configured Supabase project (credentials) for live behavior; all
schema/policy/middleware groundwork is intentionally completed first so those phases are
integration-only once credentials exist. Payments remain last before launch because of
the external eligibility dependency (ADR-005).
