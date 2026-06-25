# Phase 1 Data Model: Real-Time Permissions Panel

This feature adds no new persistent table — it reuses `users` from feature 001 and adds Redis structures + an event payload.

## Existing entity (reused): User Account

`users` table (feature 001). The mutated field:

| Field  | Type   | Notes |
|--------|--------|-------|
| `role` | `text` | The "access level" changed by this feature. CHECK constraint already limits it to `admin` / `user`. |

No schema migration required.

## Redis structures

### Session value (existing) — `session:<sid>`

JSON `{ userId, email, name, role, createdAt }`. This feature **rewrites `role`** in place when an admin changes it, preserving TTL (`SET ... KEEPTTL`).

### NEW — Reverse index `user_sessions:<userId>`

- **Type**: Redis SET of `sid` strings.
- **Maintained by**: auth-service `session.js`.
  - `createSession`: `SADD user_sessions:<userId> <sid>` then `EXPIRE user_sessions:<userId> SESSION_TTL`.
  - `destroySession`: `SREM user_sessions:<userId> <sid>` (need to read the session first to know the userId, or store sid→userId; simplest: read `session:<sid>` before delete to get userId).
- **Used by**: gateway, to enumerate a user's live sessions when applying a role change. Stale `sid`s (expired sessions) are skipped and may be pruned opportunistically (`SREM`).

### NEW — Pub/sub channel (logical) — `permissionChanged`

The Redis event channel carrying change events (managed by the Yoga Redis event target). Not a stored key.

## Event payload: Permission Change Event

Emitted on every successful role change; consumed by subscriptions.

| Field     | Type   | Notes |
|-----------|--------|-------|
| `userId`  | ID     | The affected user |
| `email`   | String | Affected user's email (for admin panel display) |
| `role`    | String | The NEW role |
| `changedBy` | ID   | Admin who made the change (acting `userId`) |
| `at`      | String | ISO timestamp |

## Validation / rules (from requirements)

- `role` change must be a valid level (`admin` | `user`) — else reject (edge case "invalid level").
- Demotion rejected if it would leave zero admins (FR-008): count `role='admin'` first.
- Mutation/query require `ctx.session.role === 'admin'` (FR-001/009).
- Subscription delivery filtered: non-admin gets only events where `userId === ctx.session.userId` (FR-011).

## State transition

Access level: `user → admin` (promote) or `admin → user` (demote, blocked if last admin). No other states. On transition, all of: DB row updated → every live session JSON for that user updated → event published.
