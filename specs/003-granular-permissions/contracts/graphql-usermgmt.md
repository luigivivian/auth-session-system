# Phase 1 Contracts: Granular Permissions & User Management

GraphQL on the gateway (`/graphql`), cookie-authenticated. Additive to features 001/002. `hasCapability(session, cap) = role==='admin' || permissions.includes(cap)`.

## Schema additions / changes

```graphql
type AdminUser {
  id: ID!
  email: String!
  name: String!
  role: String!
  permissions: [String!]!     # NEW
  hasSession: Boolean!        # NEW — active session present
}

type User {                   # (me) — add permissions
  id: ID!
  email: String!
  name: String!
  role: String!
  permissions: [String!]!     # NEW
}

type PermissionChange {       # extended
  userId: ID!
  email: String!
  role: String!
  permissions: [String!]!     # NEW
  deleted: Boolean!           # NEW
  changedBy: ID!
  at: String!
}

type Query {
  me: User
  dashboard: Dashboard
  users: [AdminUser!]!                       # gate: users:list
}

type Mutation {
  createUser(email: String!, name: String!, password: String!, role: String, permissions: [String!]): AdminUser!  # gate: users:create
  updateUser(userId: ID!, name: String!): AdminUser!            # gate: users:update
  deleteUser(userId: ID!): Boolean!                             # gate: users:delete
  setUserRole(userId: ID!, role: String!): AdminUser!           # admin only
  setUserPermissions(userId: ID!, permissions: [String!]!): AdminUser!  # admin only
}

type Subscription {
  permissionChanged: PermissionChange!   # admins: all; user: own only
}
```

## Behavior contract

| Operation | Gate | Rules |
|-----------|------|-------|
| `users` | `users:list` | returns all users incl. `permissions`, `hasSession`; no password hash |
| `createUser` | `users:create` | unique email else `BAD_USER_INPUT`; bcrypt the password; `role`/`permissions` honored **only if caller is admin** (else `role='user'`, `permissions=[]`); new user can sign in |
| `updateUser` | `users:update` | changes `name` only (authorization fields are admin-only via the editors); patches live sessions' name |
| `deleteUser` | `users:delete` | last-admin guard (`LAST_ADMIN`); delete row; invalidate the user's sessions; publish `{deleted:true}` |
| `setUserRole` | admin | validate role∈{admin,user}; atomic last-admin guard; patch sessions; publish |
| `setUserPermissions` | admin | each perm ∈ known set else `BAD_USER_INPUT`; replace `permissions`; patch sessions; publish |
| `permissionChanged` | authed | per-subscriber filter (admin all; user only `userId===self`) |

All gates: missing capability → generic `FORBIDDEN` (no existence disclosure, FR-012). All SQL parameterized.

## Contract test assertions

1. Non-admin with only `users:list`: `users` ok; `createUser`/`updateUser`/`deleteUser` → FORBIDDEN.
2. Non-admin with `users:create`: `createUser` ok (role forced `user`, perms empty); cannot pass elevated `role`/`permissions`.
3. `setUserPermissions` / `setUserRole` by non-admin → FORBIDDEN (even if they have `users:update`).
4. Admin (no explicit perms) can do all four CRUD ops (implicit capabilities).
5. After `setUserPermissions`, the target's existing session reflects the new `permissions` via `me` **without re-login** (FR-003).
6. A connected subscriber gets the change within 2s; a non-admin only for themselves.
7. `deleteUser` on an online user → their session invalidated (`me` → null) and a `deleted` event delivered.
8. Delete/demote the last admin → `LAST_ADMIN`, unchanged.
9. `createUser` then login as the new user → succeeds.

## Front-end contract (front-auth)

- Dashboard renders `<UserManagement/>` **below** the dashboard card.
- Components by `me.permissions` (admin ⇒ all): list (`users:list`), create form (`users:create`), per-row name edit (`users:update`), delete button (`users:delete`).
- Admin-only within the card: per-user capability checkboxes (`setUserPermissions`) + role select (`setUserRole`) + each user's session data (role, permissions, `hasSession`).
- Live: subscribe `permissionChanged`; on own event → re-fetch `me` (+ list) so components re-render; on own `deleted` → logout → `/login`.
