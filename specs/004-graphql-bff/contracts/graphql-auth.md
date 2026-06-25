# Phase 1 Contracts: GraphQL BFF auth

All browser↔backend traffic goes to the gateway `/graphql` (single origin). New auth operations are additive.

## Schema additions

```graphql
type Mutation {
  "Authenticate with email + password. On success establishes the session and sets the httpOnly sid cookie."
  login(email: String!, password: String!): User!
  "End the current session and clear the sid cookie. No-op if not signed in."
  logout: Boolean!
}
```

`User` is the existing type (`id, email, name, role, permissions`).

## Behavior contract

### Mutation `login(email, password)`
- Public (no session required).
- Normalize email (trim+lowercase), look up the user, `bcrypt.compare` the password.
- On success: create an opaque session in Redis (role + permissions), `setCookie(sid=…; HttpOnly; Path=/; Max-Age=TTL; SameSite=Lax[; Secure])`, return the `User`.
- On failure (unknown email OR wrong password): throw a generic error `code: UNAUTHENTICATED`, identical for both; no cookie set.
- Missing email/password → `BAD_USER_INPUT`.
- Store unavailable → error; no session, no cookie.

### Mutation `logout`
- Reads the current `sid` (cookie). Destroys the session (DEL + remove from reverse index). Clears the cookie (`Max-Age=0`). Returns `true` even if there was no session (no-op).

### Cookie delivery
- Set via a Yoga `onResponse` plugin reading a per-request `WeakMap`; the resolver calls `ctx.setCookie(string)`.

## Contract test assertions

1. `login` valid → returns `User`, response carries `Set-Cookie: sid=…; HttpOnly`; the cookie then authenticates `me`.
2. `login` wrong password → `UNAUTHENTICATED`, no `Set-Cookie`.
3. `login` unknown email → `UNAUTHENTICATED`, byte-identical to (2).
4. `login` missing field → `BAD_USER_INPUT`.
5. After `login`, `me` (same cookie) returns the user with role + permissions (session intact).
6. `logout` → returns true, response clears the cookie (`Max-Age=0`); afterwards `me` → null.
7. The browser performs **no** request to `:4000` for any flow.
8. A direct request to `:4000` from the host fails (port not published).
9. All prior flows (users CRUD, setUserRole/Permissions, permissionChanged SSE, last-admin) still pass.

## Front-end contract (front-auth)

- `lib/api.ts`: `login(email,password)` and `logout()` become GraphQL mutations via the existing `gql()` helper (credentials include). `AUTH_URL` and all REST auth calls are removed.
- `GRAPHQL_URL` is the only backend origin referenced.
- Login page and dashboard logout keep the same function signatures (`login`, `logout`) — only their implementation changes.
