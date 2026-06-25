# Implementation Plan: Real-Time Permissions Panel

**Branch**: `002-realtime-permissions` | **Date**: 2026-06-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-realtime-permissions/spec.md`

## Summary

Add an admin-only panel to change a user's role (access level). A `setUserRole` GraphQL mutation on the gateway updates Postgres, rewrites every active Redis session for that user (so the change applies without re-login), and publishes a `permissionChanged` event over Redis pub/sub. A `permissionChanged` GraphQL subscription (served over SSE by GraphQL Yoga) pushes the change to the affected user's dashboard and to admins watching the panel — no refresh. Authorization (admin-only; users only receive their own events) is enforced server-side.

## Technical Context

**Language/Version**: Node.js 20 (gateway + auth-service), Next.js 15 / React 19 (front-auth)

**Primary Dependencies**:
- gateway (new): `pg` (write role + list users), `@graphql-yoga/redis-event-target` (Redis-backed PubSub); existing `graphql-yoga` (`createPubSub`, built-in SSE subscriptions), `ioredis`
- front-auth (new): `graphql-sse` (subscription client over SSE)
- auth-service: no new deps (adds a Redis reverse index in existing `session.js`)

**Storage**: Postgres `users.role` (source of truth); Redis for sessions + a new `user_sessions:<userId>` reverse index + pub/sub channel.

**Testing**: `node:test` HTTP/SSE checks against the running stack; quickstart manual flow.

**Target Platform**: Docker Compose (existing stack).

**Project Type**: Web (3 services + DB + cache).

**Performance Goals**: Live update visible to the affected client within 2s (SC-001).

**Constraints**: Admin-only server-side (FR-001/009); last-admin protection (FR-008); a user receives only their own events (FR-011); change effective without re-login (FR-005).

**Scale/Scope**: Small — adds 1 mutation, 1 query, 1 subscription, a session reverse-index, and one admin page.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution is the unratified template — no explicit gates. Default sanity gates:

- **Simplicity**: PASS — reuses existing Redis + Postgres; SSE subscriptions are built into Yoga (no separate WebSocket server). New deps are minimal and standard.
- **Security**: PASS — mutation + admin query gated on `ctx.session.role === 'admin'` server-side; subscription payloads filtered per-subscriber so a user can't see others' data; last-admin guard prevents lockout.
- **No regression**: PASS — login/logout/me, session validation, and feature 001 untouched; only additive.

No violations → Complexity Tracking omitted.

## Project Structure

### Documentation (this feature)

```text
specs/002-realtime-permissions/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── graphql-permissions.md
└── tasks.md            # /speckit-tasks (not here)
```

### Source Code (repo root = auth-session-system/)

```text
redis-auth-service/
└── src/
    └── session.js          # MODIFIED — maintain user_sessions:<userId> index (SADD on create, SREM on destroy)

graphql-gateway/
├── src/
│   ├── db.js               # NEW — pg Pool (same pattern as auth-service)
│   ├── pubsub.js           # NEW — createPubSub on Redis event target
│   ├── sessions.js         # NEW — applyRoleToUserSessions(userId, role): rewrite each live session JSON
│   ├── schema.js           # MODIFIED — add users query, setUserRole mutation, permissionChanged subscription + authz
│   └── index.js            # MODIFIED — context already has session; ensure SSE enabled (Yoga default)
└── package.json            # MODIFIED — add pg, @graphql-yoga/redis-event-target

front-auth/
├── app/
│   ├── admin/page.tsx      # NEW — admin panel: users list + role dropdown + live list updates
│   └── dashboard/page.tsx  # MODIFIED — subscribe to own permissionChanged, update role live
├── lib/
│   └── sse.ts              # NEW — graphql-sse client + subscribe helper
└── package.json            # MODIFIED — add graphql-sse

docker-compose.yml          # MODIFIED — gateway gets DATABASE_URL + depends_on postgres
```

**Structure Decision**: The GraphQL mutation/query/subscription live in the **gateway** (it is the GraphQL surface and already holds the validated session in context). The gateway gains a `pg` pool to write `users.role` and list users, and writes session JSON directly in the shared Redis (rewriting role for the user's live sessions). The **auth-service** owns only the new reverse index `user_sessions:<userId>` because it is the component that creates/destroys sessions. This keeps one coherent GraphQL flow and avoids inventing service-to-service auth, at the cost of the gateway now writing to Postgres (acceptable — same DB, parameterized).

## Complexity Tracking

No constitution violations — section intentionally empty.
