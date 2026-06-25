# Phase 0 Research: Granular Permissions & Dynamic User Management

## Decision 1 — Capability storage: `permissions text[]` on `users`

- **Decision**: Add `permissions text[] NOT NULL DEFAULT '{}'` to `users` (migration `002_permissions.sql`). Capability strings: `users:list`, `users:create`, `users:update`, `users:delete`.
- **Rationale**: Fixed, small, per-user set → a Postgres array is the simplest faithful model (no junction table, no joins). Reads come back with `SELECT *`. Extending the set later is additive.
- **Alternatives**: `user_permissions` junction table — rejected for v1 (overkill for ≤handful of flags, adds joins). JSONB — rejected (array is simpler and queryable enough).

## Decision 2 — `admin` implies all capabilities (computed, not stored)

- **Decision**: A single `hasCapability(session, cap)` returns `session.role === 'admin' || session.permissions?.includes(cap)`. Admins are never written with the full list.
- **Rationale**: Keeps admin semantics in one place; no need to backfill/maintain admin permission arrays. Matches FR-005.
- **Alternatives**: Store all caps on admins — rejected (denormalized, drifts when the capability set grows).

## Decision 3 — Capabilities mirrored into the session; reuse 002's live rewrite + event

- **Decision**: `createSession` includes `permissions` in the session JSON. Generalize 002's `applyRoleToUserSessions` into `patchUserSessions(userId, patch)` that merges `{role?, permissions?, name?}` into each live session (KEEPTTL). The `permissionChanged` event payload gains `permissions` and a `deleted` flag.
- **Rationale**: Enforcement reads the session (no per-request DB hit); changes take effect without re-login (FR-003) exactly as role did in 002; one event drives all live re-renders.
- **Alternatives**: Read capabilities from Postgres on every request — rejected (per-request DB cost; 002 already established the session-mirror pattern).

## Decision 4 — Two authorization layers: capability-gated CRUD vs admin-only editing

- **Decision**:
  - **Capability-gated** (the resource routes): `users` query (`users:list`), `createUser` (`users:create`), `updateUser` (`users:update`), `deleteUser` (`users:delete`).
  - **Admin-only** (granting power): `setUserRole`, `setUserPermissions`.
- **Rationale**: FR-002 says only admins grant capabilities, while FR-004 says each resource validates its own capability and the model is capability-based (a non-admin with `users:create` can create). Separating "manage user records" from "manage authorization" prevents privilege escalation (a non-admin with `users:update` cannot grant themselves capabilities).
- **Alternatives**: One `updateUser` that also edits role/permissions — rejected (a `users:update` holder could self-escalate).

## Decision 5 — Password hashing for `createUser`: bcryptjs in the gateway

- **Decision**: Add `bcryptjs` to the gateway; `createUser` hashes the initial password before insert (same cost as auth-service).
- **Rationale**: Keeps the create flow in one GraphQL resolver; same algorithm/cost as login so the new user can sign in. Parameterized insert.
- **Alternatives**: Call an auth-service endpoint to create — rejected (service-to-service auth for one insert; gateway already writes `users`).

## Decision 6 — Delete invalidates sessions + live logout

- **Decision**: `deleteUser` removes the row, then `invalidateUserSessions(userId)` deletes every `session:<sid>` in the reverse index and clears the set, and publishes `permissionChanged { deleted: true }`. The client, on a `deleted` event for itself, clears and redirects to login.
- **Rationale**: FR-011 — a deleted user must not keep an active session. Reuses the reverse index from 002.
- **Alternatives**: Let sessions expire naturally — rejected (deleted user stays logged in up to TTL).

## Decision 7 — UI gating is convenience; server is the gate

- **Decision**: The dashboard renders management components by `me.permissions`, re-rendering live on events; but every action calls a server resolver that re-checks the capability. UI hiding is never the only control.
- **Rationale**: SC-002 / FR-012 — a bypassed UI (stale tab, direct call) is still rejected.

## Resolved unknowns

| Topic | Resolution |
|-------|-----------|
| Capability storage | `permissions text[]` on users |
| Admin semantics | admin ⇒ all (computed) |
| Live propagation | session mirror + 002 event (extended) |
| Authz split | capability-gated CRUD vs admin-only role/permission editing |
| Create password | bcryptjs in gateway |
| Delete | invalidate sessions + `deleted` event → client logout |
