---
description: "Task list for Database-Backed User Store"
---

# Tasks: Database-Backed User Store

**Input**: Design documents from `/specs/001-db-user-store/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/auth-api.md, quickstart.md

**Tests**: One regression test task is included because no-client-regression (FR-009 / SC-005) is a hard requirement. Full TDD was not requested, so coverage is intentionally minimal.

**Repo root**: `auth-session-system/` — all paths below are relative to it. Source lives in `redis-auth-service/`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 / US2 maps to spec.md user stories

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add the Postgres dependency, config, and container.

- [X] T001 Add `pg` (^8) to dependencies and a `"seed": "node scripts/seed.js"` script in `redis-auth-service/package.json`
- [X] T002 [P] Add `DATABASE_URL=postgres://auth:auth@localhost:5432/auth` to `redis-auth-service/.env.example`
- [X] T003 Add a `postgres:16-alpine` service to `docker-compose.yml` (env `POSTGRES_USER/PASSWORD/DB=auth`, healthcheck `pg_isready -U auth`, named volume `pgdata`, bind-mount `./redis-auth-service/migrations:/docker-entrypoint-initdb.d:ro`); wire `redis-auth-service` with `DATABASE_URL=postgres://auth:auth@postgres:5432/auth` and `depends_on: postgres (condition: service_healthy)`

**Checkpoint**: `docker compose up` starts Postgres healthy alongside the existing services.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema + DB access layer. **Blocks all user stories.**

- [X] T004 [P] Create `redis-auth-service/migrations/001_users.sql` with the `users` DDL from data-model.md (`CREATE EXTENSION IF NOT EXISTS citext;` + `CREATE TABLE IF NOT EXISTS users` with id/email(citext unique)/password_hash/name/role(check)/created_at)
- [X] T005 [P] Create `redis-auth-service/src/db.js`: a single `pg.Pool` from `process.env.DATABASE_URL`, an async `query(text, params)` helper using parameterized statements, and a `pool.on('error', ...)` log (mirror style of `src/redis.js`)

**Checkpoint**: Schema auto-applies on a fresh DB volume; `db.js` can run a parameterized query.

---

## Phase 3: User Story 1 - Sign in against persisted accounts (Priority: P1) 🎯 MVP

**Goal**: `/login` authenticates against durable Postgres accounts; session/cookie flow unchanged.

**Independent Test**: Insert one account directly (`psql ... INSERT INTO users ...` with a bcrypt hash), then `POST /login` with its credentials → `200` + `sid` cookie; wrong password / unknown email → identical `401`. No dependency on the US2 seed script.

### Tests for User Story 1

- [X] T006 [P] [US1] Regression test `redis-auth-service/test/login.test.js` (node:test): asserts valid→200 with no `password_hash` in body, wrong-password→401, unknown-email→401 byte-identical, missing field→400, mixed-case+trailing-space email→200 (FR-003, FR-007, FR-010). Seeds its own row via `db.js` in setup.

### Implementation for User Story 1

- [X] T007 [US1] Rewrite `redis-auth-service/src/users.js`: delete the in-memory array; `findByEmail(email)` becomes async — normalize with `email.trim().toLowerCase()` then parameterized `SELECT * FROM users WHERE email = $1` via `db.js`; `verifyPassword(user, password)` becomes async `bcrypt.compare(password, user.password_hash)`; keep `publicUser` returning `{id,email,name,role}` (no hash)
- [X] T008 [US1] Update `redis-auth-service/src/index.js` `/login` handler: `await findByEmail` / `await verifyPassword`; wrap the DB lookup in try/catch returning `500 {"error":"internal error"}` on store failure (FR-011, no fallback); preserve `400` for missing fields and the identical `401 {"error":"invalid credentials"}` for both unknown-email and wrong-password

**Checkpoint**: Login works against a manually-inserted account; all session/gateway/front-auth behavior unchanged.

---

## Phase 4: User Story 2 - Provision the initial accounts (Priority: P2)

**Goal**: Idempotent seeding brings an empty DB to a usable state.

**Independent Test**: Against an empty DB, run `docker compose run --rm redis-auth-service npm run seed` → the two demo accounts exist and can sign in; run again → no duplicates, no errors.

### Implementation for User Story 2

- [X] T009 [US2] Create `redis-auth-service/scripts/seed.js`: bcrypt-hash the two demo passwords (admin@example.com/admin123, user@example.com/user123 from data-model.md), `INSERT INTO users (email,password_hash,name,role) VALUES ... ON CONFLICT (email) DO NOTHING` via `db.js`, log created vs skipped, then close the pool
- [X] T010 [US2] Update `redis-auth-service/Dockerfile` to `COPY scripts ./scripts` (and `COPY migrations ./migrations`) so `npm run seed` runs inside the container

**Checkpoint**: Fresh DB → seed → both demo accounts authenticate; re-seed is a no-op.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T011 [P] Run all `specs/001-db-user-store/quickstart.md` scenarios against the running stack (credential matrix, normalization, gateway regression, restart durability, postgres-down→500, hash-not-leaked)
- [X] T012 [P] Spawn `code-reviewer` + `qa` subagents on the changed files (`db.js`, `users.js`, `index.js`, `seed.js`, `001_users.sql`, compose) per project workflow; fix reported issues
- [X] T013 Update `DEVLOG.md` (new session entry) and remove "real DB user store" from the Technical Debt list

---

## Dependencies & Execution Order

- **Phase 1 (Setup)**: start immediately. T001 → then T002 [P]; T003 after T001.
- **Phase 2 (Foundational)**: after Setup. T004 and T005 are parallel ([P]). **Blocks Phase 3 & 4.**
- **Phase 3 (US1)**: after Phase 2. T007 before T008 (index.js depends on users.js API). T006 [P] alongside.
- **Phase 4 (US2)**: after Phase 2. Independent of US1 (different files: `scripts/seed.js`, `Dockerfile`). Can run in parallel with Phase 3.
- **Phase 5 (Polish)**: after US1 (+US2 for full quickstart).

### Within US1
- T007 (users.js) → T008 (index.js). T006 test parallel.

### Parallel opportunities
- T002 ‖ (T001 prerequisite for compose env naming)
- T004 ‖ T005 (migration SQL vs db.js — different files)
- US1 (T006–T008) ‖ US2 (T009–T010) once Foundational done
- T011 ‖ T012 in Polish

---

## Parallel Example: Foundational

```bash
# Different files, no shared deps:
Task: "Create redis-auth-service/migrations/001_users.sql"      # T004
Task: "Create redis-auth-service/src/db.js"                     # T005
```

---

## Implementation Strategy

### MVP First (User Story 1)
1. Phase 1 Setup → 2. Phase 2 Foundational → 3. Phase 3 US1 → **STOP & validate** login against a manually-inserted row → MVP done.

### Incremental
- Add US2 (seeding) → empty-DB-to-usable in one command.
- Polish: quickstart validation + review/QA + docs.

---

## Notes

- [P] = different files, no dependencies.
- US1 is testable without US2 by inserting a row via `psql`; keeps stories independent.
- `index.js` change is minimal by design — `users.js` keeps its function names (FR-009).
- Commit after each task or logical group.
