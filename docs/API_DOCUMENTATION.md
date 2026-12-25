# API Documentation (v1)

Base URL (dev): `http://localhost:4000/api/v1`

All responses are JSON. Error shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "..." } }
```

Error codes: `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404),
`VALIDATION_ERROR` (400 zod / 422 database constraint), `CONCURRENT_UPDATE` (409),
`NO_PACKAGES` (422), `INVALID_TRANSITION` (422), `RATE_LIMITED` (429),
`SUPABASE_NOT_CONFIGURED` (503), `AUTH_NOT_CONFIGURED` (503), `INTERNAL_ERROR` (500).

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

### Auth — all rate-limited (implemented in PR #5)

| Endpoint | Description |
|---|---|
| `POST /auth/register` | `{ email, password (min 8), full_name (2–80), role: client\|freelancer }`; admin role rejected; tokens + profile bootstrap |
| `POST /auth/login` | Email + password → access/refresh tokens; role from DB |
| `POST /auth/refresh` | Refresh token rotation |
| `POST /auth/logout` | Revokes the session |
| `POST /auth/forgot-password` | Always 200 (no account enumeration) |
| `POST /auth/reset-password` | Token-bearing bearer; password policy enforced |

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

### Marketplace — gigs (Phase 4)

All freelancer-write endpoints require a Bearer token, `role='freelancer'` and
`status='active'` (403 otherwise). Every write goes through a privileged database RPC —
ownership is re-validated inside the transaction; the API never trusts client-side ids.

| Endpoint | Auth | Description |
|---|---|---|
| `GET /gigs` | public | Search/filter/sort/paginate. Query: `q, category, skill (slugs), min_price/max_price (cents), min_rating (1–5), delivery_days, sort=relevance\|newest\|price_asc\|price_desc\|rating (default rating), page ≤ 100, page_size ≤ 48`. Returns `{ items, total (exact), page, page_size }`; only `status='active'` listings; each item embeds the freelancer's public card |
| `GET /gigs/:slug` | public (+optional auth) | Detail with packages; non-active listings are 404 for everyone except the owner (or an admin) |
| `GET /categories`, `GET /skills` | public | Taxonomy for filters/forms |
| `GET /freelancers` | public | Freelancer discovery: `q, skill, page, page_size` |
| `POST /gigs` | freelancer | Create. Body: `title (8–120), description (50–10000), category_id?, skill_ids? ≤10, cover_image_path?, status='draft'\|'active', packages (1–3, basic required, unique tiers)`. Atomic gig+packages+skills; price synced to basic tier → `201 { gig: { id, slug, status, price_cents } }` |
| `GET /me/gigs` | freelancer | Own listings, all statuses, paginated |
| `GET /me/gigs/:id` | freelancer | Owner detail: `{ gig, packages, skill_ids }`; foreign ids → 404 |
| `PATCH /gigs/:id` | freelancer | Partial update of whitelisted fields (`title, description, category_id, delivery_days, revisions, cover_image_path, skill_ids`) + optional `expected_updated_at`. Atomic field+skill update via `update_gig` RPC. `status`/`price_cents`/`slug`/aggregates are **not** patchable (mass-assignment safe, `.strict()` → 400). Stale `expected_updated_at` → `409 CONCURRENT_UPDATE` |
| `POST /gigs/:id/status` | freelancer | `{ status: 'active'\|'paused'\|'removed', expected_updated_at? }`. `→ active` (from draft **or** paused) requires ≥ 1 package (422 `NO_PACKAGES`); invalid transitions → 422 `INVALID_TRANSITION`; conflict → 409 |
| `PUT /gigs/:id/packages` | freelancer | Full replacement (1–3 packages, basic required); atomic; price re-synced |
| `POST /gigs/:id/save` / `DELETE /gigs/:id/save` | any active user | Save/unsave favourite; active gigs only; duplicate save is idempotent |
| `GET /me/saved/gigs` | any active user | Saved listings, newest first, paginated |

## Orders — lifecycle & deliverables (Phase 6)

Order writes go through privileged RPCs (migration 0010); non-participants always
receive 404. Order status transitions: `pending → in_progress → delivered →
completed`, with `cancelled` (before delivery) and `disputed` (from
in-progress/delivered) as exits.

| Endpoint | Actor | Behavior |
|---|---|---|
| `POST /orders` | client | Body `{ gig_id, package_id }`; amount derived server-side from the package price; gig must be active; freelancer cannot order |
| `GET /me/orders?role=client\|freelancer&status=&page=&page_size=` | any active user | Own orders as client or freelancer, newest first, with gig + counterparty card fields |
| `GET /orders/:id` | participant | Full order + gig + deliverables |
| `POST /orders/:id/transition` | participant | Body `{ action, expected_updated_at? }` with `action ∈ start\|deliver\|accept\|cancel\|dispute`; optimistic locking → 409 `CONCURRENT_UPDATE`; invalid transition → 422 `INVALID_TRANSITION` |
| `POST /orders/:id/deliverables` | freelancer (owner) | Body `{ file_path, note? }`; only on in-progress/delivered orders |

## Messaging & notifications (Phase 6)

| Endpoint | Actor | Behavior |
|---|---|---|
| `POST /conversations` | any active user | Body `{ other_user_id }`; get-or-create; 201 when created, 200 when reused |
| `GET /me/conversations` | any active user | Own conversations with the other participant, most recent first |
| `GET /conversations/:id/messages?page=&page_size=` | participant | Messages oldest-first; 404 for non-participants |
| `POST /conversations/:id/messages` | participant | Body `{ body }` (1–5000 chars); updates `last_message_at`; notifies the other participant |
| `GET /me/notifications?page=&page_size=` | any active user | Own notifications, newest first |
| `POST /me/notifications/read` | any active user | Body `{ ids? }`; marks all unread (or the given ids, max 100) read; returns `{ updated }` |

## Admin users, metrics & audit logs (Phase 9)

All routes require an active `admin` profile; user updates and metrics writes go
through privileged RPCs (migration 0012).

| Endpoint | Actor | Behavior |
|---|---|---|
| `GET /admin/users?role=&status=&q=&page=&page_size=` | admin | Profiles newest first; `q` matches `full_name` |
| `PATCH /admin/users/:id` | admin | Body with any of `{ role, status, is_verified }`; admins cannot demote/deactivate themselves or remove the last active admin; writes an `admin.user_updated` audit log |
| `GET /admin/metrics` | admin | Platform counts for users, gigs, projects, orders, reviews and open trust items |
| `GET /admin/audit-logs?action=&entity_type=&page=&page_size=` | admin | Audit events newest first |

## Reviews, disputes & trust & safety (Phase 7)

Writes go through privileged RPCs (migration 0011); non-participants always receive
404. Admin routes require an active `admin` profile.

| Endpoint | Actor | Behavior |
|---|---|---|
| `POST /orders/:id/reviews` | order participant | Body `{ rating (1–5), comment? }`; completed orders only; one review per author per order → 409 on duplicates |
| `GET /orders/:id/reviews` | participant | Reviews for the order, oldest first |
| `POST /orders/:id/disputes` | participant | Body `{ reason (10–5000) }`; in-progress/delivered orders only; marks the order `disputed`; one active dispute per order |
| `GET /orders/:id/disputes` | participant | Disputes for the order with evidence |
| `POST /disputes/:id/evidence` | participant | Body `{ file_path, note? }`; active disputes only |
| `POST /reports` | any active user | Body `{ entity_type, entity_id, reason (3–500), details? }`; `entity_type ∈ gig\|project\|review\|user\|message`; unknown entities → 404 |
| `GET /me/reports?status=&page=&page_size=` | any active user | Own reports, newest first |
| `GET /admin/reports?status=&page=&page_size=` | admin | Moderation queue of all reports |
| `POST /admin/reports/:id/moderate` | admin | Body `{ status: reviewing\|actioned\|dismissed }`; terminal reports cannot be reopened |
| `GET /admin/disputes?status=&page=&page_size=` | admin | Dispute queue, newest first |
| `POST /admin/disputes/:id/resolve` | admin | Body `{ outcome: resolved\|rejected, resolution? }`; `resolved` completes the order, `rejected` restores its pre-dispute status |
| `POST /admin/reviews/:id/remove` | admin | Body `{ reason? }`; removes the review and refreshes gig rating aggregates |

## Cross-cutting behavior

- Rate limiting: general budget per IP on `/api/v1` (draft-7 `RateLimit` headers);
  stricter budget reserved for auth routes in Phase 3.
- Every response carries `x-request-id` (also logged).
- CORS: only origins in `CORS_ALLOWED_ORIGINS`.

## Planned (phase-gated)

| Phase | Endpoints |
|---|---|
| 3 | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET/PUT /me/profile`, `POST /me/avatar`, `DELETE /me` (deactivate) — **implemented, see PR #5; section above pending its own doc pass** |
| 4 | ✅ Delivered — see "Marketplace — gigs" above |
| 5 | ✅ Delivered — projects CRUD, proposals, saved freelancers (implemented in PR #7) |
| 6 | ✅ Delivered — see "Orders" and "Messaging & notifications" above |
| 7 | ✅ Delivered — see "Reviews, disputes & trust & safety" above |
| 8 | Razorpay order create, webhook (HMAC-verified, idempotent), refunds, payouts |
| 9 | ✅ Delivered in open PR #12 — admin users, metrics and audit logs above |

Endpoint behaviors are documented here as each phase lands — never before.
