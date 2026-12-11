# Freelancers Market

A production-grade freelance marketplace: clients post briefs, freelancers sell services,
orders move through a secure escrow-style lifecycle.

**Stack:** Next.js + TypeScript + Tailwind (`apps/web`) · Node.js + Express + TypeScript (`apps/api`) · Supabase (Postgres + Auth + Storage, `supabase/`)

## Getting started

```bash
npm install
cp .env.example apps/api/.env          # fill in Supabase credentials
npm run dev:api                        # Express API on :4000
npm run dev:web                        # Next.js app on :3000
```

## Database

```bash
cd supabase
supabase db push        # apply migrations (0001 schema, 0002 RLS)
supabase db reset       # rebuild + seed locally
```

## Scripts (root)

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint across the monorepo |
| `npm run typecheck` | TypeScript project checks |
| `npm test` | API test suite (vitest) |
| `npm run build` | Build all workspaces |

## Documentation

- [`docs/AUDIT_AND_BLUEPRINT.md`](docs/AUDIT_AND_BLUEPRINT.md) — architecture, schema, roadmap
- [`docs/TECHNICAL_RISKS.md`](docs/TECHNICAL_RISKS.md) — risk register and mitigations
- [`docs/api.md`](docs/api.md) — endpoint reference (grows per phase)

## Status

Phase 0 — foundation. See the roadmap in `docs/AUDIT_AND_BLUEPRINT.md` for what is
implemented vs planned. Features are claimed complete only when implemented **and** tested.
