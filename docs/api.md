# API Reference (v1)

Base URL (dev): `http://localhost:4000/api/v1`

All responses are JSON. Errors use the shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "..." } }
```

## Implemented

### Health

`GET /health` → `200 OK`

```json
{
  "status": "ok",
  "service": "freelancers-market-api",
  "version": "0.1.0",
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

## Planned (per roadmap phase)

| Phase | Endpoints |
|---|---|
| 1 | `POST /auth/register`, `POST /auth/login` (via Supabase), `GET/PUT /me`, `POST /me/avatar` |
| 2 | `GET /categories`, gigs CRUD, `GET /gigs` (search/filter), projects CRUD, proposals |
| 3 | Orders lifecycle transitions, deliverables, reviews, conversations/messages, notifications |
| 4 | Razorpay order creation, webhook verification, payouts |
| 5 | Disputes, admin moderation, reporting |

Endpoint behaviors and authorization rules are added here as each phase lands.
