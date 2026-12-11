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

- [`docs/AUDIT_AND_BLUEPRINT.md`](docs/AUDIT_AND_BLUEPRINT.md) — architecture, schema, roadmap
- [`docs/TECHNICAL_RISKS.md`](docs/TECHNICAL_RISKS.md) — risk register and mitigations
- [`docs/api.md`](docs/api.md) — endpoint reference (grows per phase)

## Status

Phase 0 — foundation. See the roadmap in `docs/AUDIT_AND_BLUEPRINT.md` for what is
implemented vs planned. Features are claimed complete only when implemented **and** tested.
