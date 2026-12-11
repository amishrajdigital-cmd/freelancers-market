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

### Auth — `POST /auth/register`
`{ "email", "password" (min 8), "full_name" (2–80), "role": "client"|"freelancer" }` →
`201 { user, session?, message }`. `role: "admin"` is rejected (400); duplicate email →
`409 EMAIL_TAKEN`; unknown fields rejected (mass-assignment protection). Strictly rate-limited.

### Auth — `POST /auth/login`
`{ "email", "password" }` → `200 { user, session, role }` (role loaded from `profiles`).
`401 INVALID_CREDENTIALS` · `403 ACCOUNT_SUSPENDED` / `ACCOUNT_DEACTIVATED`.

### Auth — `POST /auth/refresh`
`{ "refresh_token" }` → `200 { session }`; used refresh tokens are invalidated · `401` on failure.

### Auth — `POST /auth/logout` (Bearer)
Revokes the session server-side → `204`. Idempotent.

### Auth — `POST /auth/forgot-password`
`{ "email" }` → always `200` with an identical generic message (no account enumeration).

### Auth — `POST /auth/reset-password` (Bearer = token from the reset link)
`{ "password" }` → `200` · `401` invalid/expired token.

### Profiles — all require a valid Bearer token; role/status loaded from `profiles`

| Endpoint | Description |
|---|---|
| `GET /me/profile` | Own profile + skills + education + portfolio + `completion {percent, missing}` |
| `PUT /me/profile` | Whitelisted, role-appropriate fields (`.strict()` — protected/unknown fields → 400) |
| `PUT /me/skills` | Freelancer only; replaces the full skill set; validates slugs (400 `UNKNOWN_SKILL`) |
| `GET/POST /me/education`, `DELETE /me/education/:id` | Freelancer education entries; owner-scoped (IDOR-safe) |
| `GET/POST /me/portfolio`, `DELETE /me/portfolio/:id` | Portfolio items; owner-scoped |
| `POST /me/deactivate` | Self-deactivation → `status='deactivated'`, all access blocked with `403` |
| `GET /freelancers/:id` | **Public** freelancer profile view (no auth); clients/unknown → 404 |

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
