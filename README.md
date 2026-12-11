# Freelancers Market

A professional freelance marketplace: clients discover freelancers, publish projects,
receive proposals, hire, manage orders, communicate, pay and review. India-first,
architecture-ready for international expansion.

**Stack:** Next.js 14 + TypeScript + Tailwind (`apps/web`) · Node.js 22 + Express + TypeScript (`apps/api`) · Supabase (Postgres + RLS + Auth + Storage, `supabase/`)

## Status

Phase 2 complete — schema (23 tables), hardened RLS with an executable 43-assertion
security suite, backend foundation (auth middleware, rate limits, structured logging),
brand system and landing page. Auth, marketplace, orders and payments are phase-gated —
see [`docs/ROADMAP.md`](docs/ROADMAP.md) for the honest, per-phase status. Features are
claimed complete only when implemented **and** tested.

## Getting started

```bash
npm install
cp .env.example apps/api/.env          # fill in Supabase credentials
npm run dev:api                        # Express API on :4000
npm run dev:web                        # Next.js app on :3000
```

## Database

```bash
supabase db push                       # apply migrations 0001-0004
supabase/tests/run.sh                  # RLS/security suite on local Postgres
```

## Scripts (root)

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint across the monorepo |
| `npm run typecheck` | TypeScript project checks |
| `npm test` | API test suite (vitest) |
| `npm run build` | Build all workspaces |

## Documentation

| Doc | Contents |
|---|---|
| [Product requirements](docs/PRODUCT_REQUIREMENTS.md) | Modules and per-module status |
| [Architecture](docs/ARCHITECTURE.md) | System shape, components, decisions |
| [Database schema](docs/DATABASE_SCHEMA.md) | 23 tables, enums, triggers, conventions |
| [API documentation](docs/API_DOCUMENTATION.md) | Endpoints (implemented + phase plan) |
| [Security](docs/SECURITY.md) | Measures in place, planned controls, threat model |
| [Technical risks](docs/TECHNICAL_RISKS.md) | Risk register + full RLS policy matrix |
| [Decision log](docs/DECISION_LOG.md) | ADRs with rationale |
| [Testing](docs/TESTING.md) | Suites, rules, gaps |
| [Deployment](docs/DEPLOYMENT.md) | Environments, env vars, migration rules |
| [Roadmap](docs/ROADMAP.md) | Phase statuses with classification |
| [Blueprint](docs/AUDIT_AND_BLUEPRINT.md) | Original audit + architecture blueprint |
