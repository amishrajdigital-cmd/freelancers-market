# API Documentation (v1)

Base URL (dev): `http://localhost:4000/api/v1`

All responses are JSON. Error shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "..." } }
```

Error codes: `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404),
`VALIDATION_ERROR` (400), `RATE_LIMITED` (429), `SUPABASE_NOT_CONFIGURED` (503),
`AUTH_NOT_CONFIGURED` (503), `INTERNAL_ERROR` (500).

## Implemented

### Health — `GET /health` (public, rate-limited)

```json
{ "status": "ok", "service": "freelancers-market-api", "version": "0.1.0", "timestamp": "..." }
```

### Current user — `GET /me` (Bearer token required)

Headers: `Authorization: Bearer <supabase-access-token>`

```json
{ "user": { "id": "uuid", "email": "user@example.com" }, "role": "client" }
```

- Verifies the token server-side against Supabase Auth; loads the role from
  `profiles.role` (never from client claims).
- `401` missing/invalid token · `403` never for this endpoint ·
  `503` when Supabase is not configured on the environment.
- Role-based guards (`requireRole`) are available to all future routes; admin-only
  endpoints will return `403` for `client`/`freelancer` roles.

## Cross-cutting behavior

- Rate limiting: general budget per IP on `/api/v1` (draft-7 `RateLimit` headers);
  stricter budget reserved for auth routes in Phase 3.
- Every response carries `x-request-id` (also logged).
- CORS: only origins in `CORS_ALLOWED_ORIGINS`.

## Planned (phase-gated)

| Phase | Endpoints |
|---|---|
| 3 | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET/PUT /me/profile`, `POST /me/avatar`, `DELETE /me` (deactivate) |
| 4 | `GET /categories`, `GET /skills`, gigs CRUD, `GET /gigs` (search/filter/sort/paginate), `GET /gigs/:slug`, saved gigs |
| 5 | projects CRUD, `GET /projects`, proposals submit/withdraw/accept/reject |
| 6 | orders lifecycle transitions, deliverables, conversations, messages, notifications |
| 7 | reviews, reports, disputes + evidence |
| 8 | Razorpay order create, webhook (HMAC-verified, idempotent), refunds, payouts |
| 9 | admin: users, moderation queues, disputes, analytics, audit logs |

Endpoint behaviors are documented here as each phase lands — never before.
