# Phase 1 Contracts: Database-Backed User Store

Two contracts: the **client-facing REST API** (unchanged — FR-009) and the **internal data contract** (new). The REST contract is reproduced to assert it must not drift.

## A. REST API — `redis-auth-service` (UNCHANGED)

Base URL (dev): `http://localhost:4000`. Cookie `sid` is httpOnly, `SameSite=Lax`, TTL = `SESSION_TTL`.

### POST `/login`

Request:
```json
{ "email": "admin@example.com", "password": "admin123" }
```

| Outcome | Status | Body | Cookie |
|---------|--------|------|--------|
| Valid credentials | `200` | `{ "user": { "id", "email", "name", "role" } }` | sets `sid` |
| Missing email/password | `400` | `{ "error": "email and password are required" }` | none |
| Unknown email OR wrong password | `401` | `{ "error": "invalid credentials" }` | none |
| **Store unavailable** (NEW behavior) | `500` | `{ "error": "internal error" }` | none |

Invariants: response `user` NEVER contains `password_hash`. The `401` body is identical for unknown-email and wrong-password (FR-003). No in-memory fallback on `500` (FR-011).

### POST `/logout`
Deletes the session from Redis and clears the cookie. `200 { "ok": true }`. Unchanged.

### GET `/me`
Returns `{ "user": {...} }` for a valid `sid`, else `401`. Unchanged.

### Contract test assertions (regression)

1. `POST /login` valid → `200`, `Set-Cookie: sid=...; HttpOnly`, body has no `password_hash`.
2. `POST /login` wrong password → `401 {"error":"invalid credentials"}`.
3. `POST /login` unknown email → `401 {"error":"invalid credentials"}` (byte-identical to #2).
4. `POST /login` missing field → `400`.
5. `POST /login` with `ADMIN@EXAMPLE.COM ` (case+space) → `200` (FR-010).
6. GraphQL gateway `me`/`dashboard` with the issued cookie → unchanged data (no gateway change).

## B. Internal data contract — `users.js` module API

`src/index.js` depends on these; signatures preserved, now async + Postgres-backed.

```text
findByEmail(email: string) -> Promise<User | undefined>
    Normalizes email (trim+lowercase), SELECT by email. Returns row incl. password_hash, or undefined.

verifyPassword(user: User, password: string) -> Promise<boolean>
    bcrypt.compare(password, user.password_hash).

publicUser(user: User) -> { id, email, name, role }     // UNCHANGED — strips password_hash
```

Where `User = { id, email, password_hash, name, role, created_at }`.

## C. Database contract

- Table `users` per [data-model.md](../data-model.md).
- Connection via `DATABASE_URL` (e.g. `postgres://auth:auth@postgres:5432/auth`).
- Schema applied by `migrations/001_users.sql` (initdb). Seed by `scripts/seed.js` (idempotent).
- Query access via parameterized `pg` statements only (no string interpolation).
