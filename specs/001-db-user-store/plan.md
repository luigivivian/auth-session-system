# Implementation Plan: Database-Backed User Store

**Branch**: `001-db-user-store` | **Date**: 2026-06-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-db-user-store/spec.md`

## Summary

Replace the in-memory bcrypt demo user list in `redis-auth-service` with durable accounts in a relational store. `/login` looks up the account by normalized email and verifies the password against the stored bcrypt hash; on success the existing opaque-session-in-Redis + httpOnly-cookie flow is unchanged. The GraphQL gateway and front-auth are untouched. A Postgres container is added to compose for self-contained dev; production points at a managed Postgres (Supabase) by swapping the connection string.

## Technical Context

**Language/Version**: Node.js 20 (existing service), ES modules

**Primary Dependencies**: Express 4, ioredis 5, bcryptjs 2 (existing); **`pg` 8** (new — node-postgres) for Postgres access

**Storage**: PostgreSQL 16 (compose container `postgres:16-alpine`); Supabase-compatible — same wire protocol, swap `DATABASE_URL` for production. Redis remains the session store (unchanged).

**Testing**: Node built-in `node:test` + supertest-style HTTP checks; manual `quickstart.md` curl flow; existing docker-compose end-to-end

**Target Platform**: Linux container (Docker Compose)

**Project Type**: Web service (backend microservice within a 3-service system)

**Performance Goals**: Single indexed email lookup per login; sign-in < 1s (SC-003). Negligible added latency vs in-memory (one indexed query).

**Constraints**: No client-facing contract change (FR-009); fail-safe on DB outage, no in-memory fallback (FR-011); passwords only ever stored hashed (FR-007).

**Scale/Scope**: Small — single shared DB, dozens-to-thousands of accounts. Replaces ~20 lines of `users.js`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

The project constitution (`.specify/memory/constitution.md`) is the unmodified template — no ratified principles are defined, so there are no explicit gates to enforce. Applying default engineering sanity gates:

- **Simplicity**: PASS — one new dependency (`pg`), one new table, one new module + one seed script. No ORM, no repository abstraction (direct parameterized SQL).
- **No regression**: PASS — public REST contract and session flow preserved (FR-009); gateway/front-auth untouched.
- **Security**: PASS — parameterized queries (no SQL injection), bcrypt retained, no plaintext storage, generic auth-failure message preserved.

No violations → Complexity Tracking table omitted.

## Project Structure

### Documentation (this feature)

```text
specs/001-db-user-store/
├── plan.md              # This file
├── research.md          # Phase 0 — decisions & rationale
├── data-model.md        # Phase 1 — users table + entity
├── quickstart.md        # Phase 1 — validation/run guide
├── contracts/
│   └── auth-api.md      # Phase 1 — REST contract (unchanged) + DB contract
└── tasks.md             # Phase 2 — created by /speckit-tasks (NOT here)
```

### Source Code (repository root = auth-session-system/)

```text
redis-auth-service/
├── migrations/
│   └── 001_users.sql        # NEW — schema (mounted to postgres initdb)
├── scripts/
│   └── seed.js              # NEW — idempotent upsert of initial accounts
├── src/
│   ├── db.js                # NEW — pg Pool, query helpers
│   ├── users.js             # MODIFIED — findByEmail/verifyPassword now hit Postgres
│   ├── session.js           # unchanged
│   ├── redis.js             # unchanged
│   └── index.js             # unchanged (uses users.js + session.js)
├── package.json             # MODIFIED — add pg dep, add "seed" script
├── Dockerfile               # MODIFIED — copy migrations/ + scripts/
└── .env.example             # MODIFIED — add DATABASE_URL

docker-compose.yml           # MODIFIED — add postgres service + volume; auth depends_on it
```

**Structure Decision**: Extend the existing `redis-auth-service` in place (web-service, not a new project). New persistence isolated in `src/db.js`; `users.js` keeps its current function signatures (`findByEmail`, `verifyPassword`, `publicUser`) so `index.js` needs no change — they become async and query Postgres. This minimizes blast radius and satisfies FR-009.

## Complexity Tracking

No constitution violations — section intentionally empty.
