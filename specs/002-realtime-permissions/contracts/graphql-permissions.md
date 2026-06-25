# Phase 1 Contracts: Real-Time Permissions Panel

GraphQL surface on the gateway (`http://localhost:4001/graphql`). All operations authenticate via the existing `sid` cookie (`credentials: include`). New types/operations are **additive** to feature 001's `me` / `dashboard`.

## Schema additions

```graphql
type AdminUser {
  id: ID!
  email: String!
  name: String!
  role: String!
}

type PermissionChange {
  userId: ID!
  email: String!
  role: String!
  changedBy: ID!
  at: String!
}

type Query {
  "Admin-only: list all users for the panel"
  users: [AdminUser!]!
}

type Mutation {
  "Admin-only: set a user's role; persists, updates live sessions, publishes event"
  setUserRole(userId: ID!, role: String!): AdminUser!
}

type Subscription {
  "Push role changes. Admins get all; a regular user gets only their own."
  permissionChanged: PermissionChange!
}
```

## Behavior contract

### Query `users`
- **Authz**: `FORBIDDEN` unless `ctx.session.role === 'admin'`.
- Returns all accounts (`id, email, name, role`), never password hashes.

### Mutation `setUserRole(userId, role)`
- **Authz**: `FORBIDDEN` unless caller is admin.
- **Validation**: `role ∈ {admin, user}` else `BAD_USER_INPUT`. Unknown `userId` → error.
- **Last-admin guard**: if target is currently the only admin and `role !== 'admin'` → error `LAST_ADMIN` (no change).
- **Effects (all-or-nothing ordering)**:
  1. `UPDATE users SET role=$2 WHERE id=$1` (parameterized).
  2. For each `sid` in `user_sessions:<userId>` whose `session:<sid>` exists: rewrite stored JSON `role`, `SET ... KEEPTTL`.
  3. Publish `permissionChanged { userId, email, role, changedBy, at }`.
- **Returns**: updated `AdminUser`.

### Subscription `permissionChanged`
- **Authz**: must be authenticated. Server-side filter:
  - admin → receive every event.
  - non-admin → receive only events where `userId === ctx.session.userId`.
- **Transport**: SSE (Yoga default). Cookie authenticates the stream.
- **Recovery**: on reconnect the client re-runs `me` / `users` to get current state (no replay of missed events).

## Contract test assertions

1. `users` as non-admin → `FORBIDDEN`; as admin → array incl. all users, no `password*` field.
2. `setUserRole` as non-admin → `FORBIDDEN`, DB unchanged.
3. `setUserRole(admin→user)` on the only admin → `LAST_ADMIN`, DB unchanged.
4. `setUserRole(user→admin)` valid → returns updated role; DB reflects it.
5. After (4), the target user's existing session (same `sid`) reports the new role via `me` / `dashboard` WITHOUT re-login.
6. A connected subscriber receives a `permissionChanged` event within 2s of the mutation.
7. A non-admin subscriber does NOT receive events for other users (only their own).

## Front-end contract (front-auth)

- `/admin` (admin-only route): renders `users`; a role control calls `setUserRole`; subscribes to `permissionChanged` to update the list live. Non-admins visiting → redirected/denied.
- `/dashboard`: subscribes to `permissionChanged` for the current user; on event, updates the shown role live (and hides the admin link if demoted).
- Unchanged: login/logout, `me`, `dashboard` query, cookie flow.
