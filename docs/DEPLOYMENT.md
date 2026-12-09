# Deployment (draft — finalized at Phase 11)

## Environments

| Environment | Frontend | API | Database |
|---|---|---|---|
| Local dev | `npm run dev:web` (:3000) | `npm run dev:api` (:4000) | Supabase project (dev keys) or local Postgres for schema tests |
| Production | Vercel (recommended for Next.js) | Node 22 host (Railway/Render/Fly/VPS) | Supabase project (separate keys, secrets rotated) |

## Required environment variables

See `.env.example`. Production requires: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` (API only), `CORS_ALLOWED_ORIGINS` (production web origin),
optional `RAZORPAY_KEY_ID/KEY_SECRET/WEBHOOK_SECRET` (Phase 8).

**The service-role key must exist only in the API environment.** Never add it to the
web app, CI logs, or client bundles.

## Database migrations

Migrations are plain SQL applied with the Supabase CLI:

```bash
supabase db push        # applies supabase/migrations/* in order
supabase db reset       # local rebuild + seed (dev only)
```

**Rule:** no migration is applied to staging/production without explicit owner
approval. Verify the RLS suite (`supabase/tests/run.sh`) passes locally first.

## CI/CD

`.github/workflows/ci.yml` runs lint → typecheck → API tests → production builds on
every PR. Deployment workflows (preview + production, with manual approval gates) are
added at Phase 11 once hosting targets are confirmed.

## Not yet deployable

The application is not launch-deployable until Phases 3–9 (auth, marketplace, orders,
payments, admin) are implemented. Deploying the current foundation would expose only
the health endpoint and placeholder pages.
