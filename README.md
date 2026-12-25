# Freelancers Market

A professional freelance marketplace: clients discover freelancers, publish projects,
receive proposals, hire, manage orders, communicate, pay and review. India-first,
architecture-ready for international expansion.

**Stack:** Next.js 14 + TypeScript + Tailwind (`apps/web`) · Node.js 22 + Express + TypeScript (`apps/api`) · Supabase (Postgres + RLS + Auth + Storage, `supabase/`)

## Status

Phases 0–6 are merged into `main`; Phases 7 and 9 are implemented on open PRs
(see
[`docs/ROADMAP.md`](docs/ROADMAP.md) for the honest, per-phase status): schema
(28 tables), hardened RLS with an executable security suite, backend
foundation (auth middleware, rate limits, structured logging), Supabase Auth flows and
profile APIs, the marketplace (gig CRUD via privileged RPCs, full-text search with
filters/sorts/pagination, saved gigs, freelancer discovery), projects & proposals
(briefs, hiring handoff, saved freelancers), and orders & messaging (order lifecycle
via locked privileged RPCs with optimistic concurrency, deliverables, conversations,
notifications) with its UI, plus reviews, disputes, reports and moderation (Phase 7),
and admin user management, metrics and audit logs (Phase 9). Payments remain blocked
on Razorpay account and Route eligibility. Migration 0014 closes additional
admin-status, proposal-state and concurrent-admin authorization gaps. Live Supabase
behavior is unverified until project credentials exist; features are claimed complete
only when implemented **and** tested.

## Getting started

```bash
npm install
cp .env.example apps/api/.env          # fill in Supabase credentials
npm run dev:api                        # Express API on :4000
npm run dev:web                        # Next.js app on :3000
```

## Database

```bash
supabase db push                       # apply migrations 0001-0014
supabase/tests/run.sh                  # RLS/security suite on local Postgres
```

## Scripts (root)

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint across the monorepo |
| `npm run typecheck` | TypeScript project checks |
| `npm test` | API test suite (vitest) |
| `npm run build` | Build all workspaces |

## Static marketing website

A dependency-free static marketing site lives at the repository root:

| Page | Purpose |
| --- | --- |
| `index.html` | Landing page with hero, features, how-it-works, featured freelancers, testimonials |
| `freelancers.html` | Talent directory with category filtering (client-side) |
| `freelancer.html` | Freelancer profile, rendered from `?id=` query param |
| `pricing.html` | Plans and FAQ |
| `about.html` | Company story and process |
| `contact.html` | Contact / join form (front-end only, wired for a backend later) |

Structure:

```
css/styles.css   # Single stylesheet, responsive, no framework
js/data.js       # Freelancer dataset (9 profiles) and categories
js/main.js       # Nav toggle, directory filtering, profile rendering, form handler
```

Run locally — no build step; open `index.html` in a browser or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Static hosting works out of the box (GitHub Pages, Netlify, Vercel, S3). No environment
variables or server required. The product application itself is the Next.js app under
`apps/web`; this site is marketing only.

## Documentation

| Doc | Contents |
|---|---|
| [Product requirements](docs/PRODUCT_REQUIREMENTS.md) | Modules and per-module status |
| [Architecture](docs/ARCHITECTURE.md) | System shape, components, decisions |
| [Database schema](docs/DATABASE_SCHEMA.md) | 28 tables, RPC contracts, indexes, enums, triggers |
| [API documentation](docs/API_DOCUMENTATION.md) | Endpoints (implemented + phase plan) |
| [Security](docs/SECURITY.md) | Measures in place, planned controls, threat model |
| [Technical risks](docs/TECHNICAL_RISKS.md) | Risk register + full RLS policy matrix |
| [Decision log](docs/DECISION_LOG.md) | ADRs with rationale |
| [Testing](docs/TESTING.md) | Suites, rules, gaps |
| [Deployment](docs/DEPLOYMENT.md) | Environments, env vars, migration rules |
| [Roadmap](docs/ROADMAP.md) | Phase statuses with classification |
| [Blueprint](docs/AUDIT_AND_BLUEPRINT.md) | Original audit + architecture blueprint |
