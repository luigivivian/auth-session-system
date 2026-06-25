# Phase 0 Research: Database-Backed User Store

All Technical Context items were resolvable from the existing system and stack preference; no `NEEDS CLARIFICATION` remained. Decisions below.

## Decision 1 — Database engine: PostgreSQL 16

- **Decision**: Add a `postgres:16-alpine` container to docker-compose as the account store. Production uses managed Postgres (Supabase).
- **Rationale**: Stack preference is Supabase, which *is* Postgres over the standard wire protocol. Using plain Postgres in dev means zero code change to move to Supabase — only `DATABASE_URL` changes. A single Postgres container keeps `docker compose up` self-contained, unlike the full Supabase stack (10+ containers) which contradicts the "easy setup/run" goal.
- **Alternatives considered**:
  - *Full Supabase local stack*: rejected — heavyweight for a single `users` table; slow first-run.
  - *SQLite*: rejected — not the production target; loses parity, no container/network story.
  - *Keep data in Redis*: rejected — Redis is the session cache; mixing durable account-of-record data into it muddies responsibilities and durability guarantees.

## Decision 2 — Node DB client: `pg` (node-postgres) with a Pool

- **Decision**: Use `pg` 8 with a single `pg.Pool` in `src/db.js`. Direct parameterized SQL, no ORM.
- **Rationale**: One indexed lookup-by-email plus a seed upsert — an ORM is overkill (complexity budget). `pg` is the de-facto Postgres driver, works identically against Supabase's Postgres. Parameterized queries prevent SQL injection at the boundary.
- **Alternatives considered**:
  - *`@supabase/supabase-js`*: rejected — adds a REST/PostgREST layer and requires the Supabase API gateway; unnecessary for server-side SQL and breaks the plain-Postgres-in-dev simplicity.
  - *Prisma/Knex*: rejected — migration tooling + generated client is disproportionate to one table.

## Decision 3 — Email normalization & uniqueness: `citext` + app-side trim/lowercase

- **Decision**: Store email in a `citext` (case-insensitive text) column with a UNIQUE constraint. The app also `.trim().toLowerCase()` before querying.
- **Rationale**: `citext` makes the UNIQUE constraint and lookups case-insensitive at the DB (satisfies FR-005, FR-010) even if a row is inserted out-of-band. App-side trim handles surrounding whitespace, which `citext` does not. Defense in two layers.
- **Alternatives considered**:
  - *App-only normalization on a `text` column*: rejected — a direct INSERT could create `Admin@…` vs `admin@…` duplicates.
  - *`LOWER(email)` functional index*: viable but `citext` is simpler and self-documenting.

## Decision 4 — Schema provisioning vs seeding split

- **Decision**: Schema (table + extension + constraints) via `migrations/001_users.sql` mounted into the Postgres container's `/docker-entrypoint-initdb.d/`. Account data via an idempotent `scripts/seed.js` run with `npm run seed` (or a one-shot compose command).
- **Rationale**: initdb scripts run automatically on an empty data volume — perfect for DDL with no app dependency. Seeding requires bcrypt hashing, which must happen in Node (same algorithm/cost as login), so it cannot live in pure SQL. `seed.js` uses `INSERT ... ON CONFLICT (email) DO NOTHING` for idempotency (FR-008, US2 scenario 2).
- **Alternatives considered**:
  - *Seed inside init SQL with pre-hashed strings*: rejected — bakes hashes into VCS and risks cost-factor drift from the app.
  - *Auto-seed on service boot*: rejected — surprising side effect, races across replicas; provisioning should be an explicit operator step.

## Decision 5 — Fail-safe on store outage

- **Decision**: On any DB error during login, return `500` and create no session. Never fall back to a hardcoded list.
- **Rationale**: FR-011. Pool errors propagate; the `/login` handler wraps the lookup in try/catch and returns a generic 500. This also removes the in-memory user array entirely (no fallback can exist if it is deleted).
- **Alternatives considered**: *Cache last-known users in memory* — rejected — reintroduces the exact stale/hardcoded behavior the feature removes.

## Decision 6 — Keep `users.js` function signatures (async)

- **Decision**: `findByEmail(email)` and `verifyPassword(user, password)` stay as the module API but become async and query Postgres. `index.js` already `await`s `createSession`; it will `await` these too. `publicUser` is unchanged.
- **Rationale**: Minimizes diff and blast radius (FR-009) — only `users.js` internals and one `await` in `index.js` change.

## Resolved unknowns summary

| Topic | Resolution |
|-------|-----------|
| Storage engine | Postgres 16 (Supabase-compatible) |
| DB client | `pg` 8 Pool, parameterized SQL |
| Email uniqueness/case | `citext` UNIQUE + app trim/lowercase |
| Schema delivery | init SQL via docker-entrypoint-initdb.d |
| Seeding | idempotent `npm run seed` (ON CONFLICT DO NOTHING) |
| Outage behavior | 500, no session, no fallback |
