# Implementation Plan: Granular Permissions & Dynamic User Management

**Branch**: `003-granular-permissions` | **Date**: 2026-06-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-granular-permissions/`

## Summary

Add a per-user `permissions text[]` capability set (`users:list|create|update|delete`) carried in the Redis session alongside `role`. The gateway gains capability-gated CRUD resolvers (`users` query, `createUser`/`updateUser`/`deleteUser`) plus admin-only authorization editors (`setUserRole`, `setUserPermissions`). Each resolver validates the matching capability server-side (`admin` implies all). Capability/role changes rewrite live sessions and publish an extended `permissionChanged` event (now carrying `permissions` and a `deleted` flag); the front-auth dashboard renders a user-management card below it whose components show/hide by the current user's capabilities and re-render live via the existing SSE subscription. Deleting a user invalidates their sessions and logs them out live.

## Technical Context

**Language/Version**: Node 20 (auth-service, gateway), Next.js 15/React 19 (front-auth)

**Primary Dependencies**: existing (`pg`, `ioredis`, `graphql-yoga`, `@graphql-yoga/redis-event-target`, `graphql-sse`, `bcryptjs`); **add `bcryptjs` to graphql-gateway** (hash passwords for createUser)

**Storage**: Postgres `users.permissions text[]` (new column, migration); Redis session JSON gains `permissions`; reverse index `user_sessions:<userId>` reused for live rewrite + delete-invalidation.

**Testing**: `node:test` HTTP + SSE checks against the running stack; quickstart.

**Target Platform**: Docker Compose.

**Project Type**: Web (3 services + DB + cache), extends features 001 & 002.

**Performance Goals**: capability change visible to the affected client within 2s (SC-001).

**Constraints**: server-side enforcement on every resource (SC-002/FR-004); only admin edits capabilities (FR-002); last-admin protected on demote AND delete (FR-013); per-subscriber event privacy (FR-014).

**Scale/Scope**: capabilities scope the `users` resource only (v1). 4 CRUD resolvers + 2 editor mutations + 1 column + dashboard card.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution is the unratified template — default gates:

- **Security**: PASS — every resolver gated by an explicit capability check from the session; capability editing restricted to admins; generic forbidden messages; last-admin guard on demote + delete. This is the feature's core, not an afterthought.
- **Simplicity**: PASS — `text[]` column (no junction table) for a small fixed set; one shared `hasCapability` helper; reuses 002's session-rewrite + pub/sub + SSE rather than new transport.
- **No regression**: PASS — login/session/cookie and 001/002 behavior preserved; additive column with default `'{}'`.

No violations → Complexity Tracking omitted.

## Project Structure

### Documentation (this feature)

```text
specs/003-granular-permissions/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── graphql-usermgmt.md
└── tasks.md            # /speckit-tasks (not here)
```

### Source Code (repo root = auth-session-system/)

```text
redis-auth-service/
├── migrations/
│   └── 002_permissions.sql   # NEW — users.permissions text[] not null default '{}'
└── src/
    ├── session.js            # MODIFIED — include permissions in session payload
    └── users.js              # (unchanged; SELECT * already returns permissions)

graphql-gateway/
├── src/
│   ├── auth.js               # NEW — hasCapability(session, cap) / requireCapability / requireAdmin (admin ⇒ all)
│   ├── sessions.js           # MODIFIED — patchUserSessions(userId, patch) (role+permissions+name); invalidateUserSessions(userId) for delete
│   ├── schema.js             # MODIFIED — permissions field; users(list); createUser/updateUser/deleteUser (capability-gated); setUserPermissions (admin); extend permissionChanged payload
│   └── ...                   # db.js, pubsub.js, index.js as-is
└── package.json              # MODIFIED — add bcryptjs

front-auth/
├── app/
│   └── dashboard/page.tsx    # MODIFIED — render <UserManagement/> card below; live re-render on permission events; logout on deleted
├── components/
│   └── UserManagement.tsx    # NEW — capability-gated list/create/update/delete + admin capability/role editor
└── lib/
    ├── api.ts                # MODIFIED — me{permissions}; users(); createUser/updateUser/deleteUser/setUserRole/setUserPermissions helpers
    └── sse.ts                # MODIFIED — PermissionChange carries permissions + deleted

docker-compose.yml            # (no change — gateway already has DATABASE_URL/REDIS_URL)
```

**Structure Decision**: Capabilities live as a `text[]` on `users`, mirrored into the session like `role` (feature 002), so enforcement and live updates reuse existing machinery. Authorization editing (role, capabilities) stays admin-only; the four CRUD resolvers are capability-gated so a non-admin granted `users:create` can genuinely create. The dashboard hosts the management card (per the "below the dashboard" requirement); `admin`-only sections (capability/role toggles) appear within it.

## Complexity Tracking

No constitution violations — section intentionally empty.
