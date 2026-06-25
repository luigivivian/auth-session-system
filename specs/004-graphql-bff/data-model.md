# Phase 1 Data Model: GraphQL BFF

No persistent schema changes. This feature reroutes the auth entry; the data shapes are unchanged from features 001–003.

## Session (unchanged) — Redis `session:<sid>`

```json
{ "userId", "email", "name", "role", "permissions": [...], "createdAt" }
```

Created on `login`, removed on `logout`. Same TTL, same reverse index `user_sessions:<userId>`. The only change is **who** writes it (now the gateway's `login` mutation instead of the auth REST `/login`).

## User Account (unchanged) — Postgres `users`

Source of credentials (`password_hash`) and authorization (`role`, `permissions`). Read by the `login` mutation for verification; not modified by this feature.

## Cookie (unchanged shape)

`sid=<opaque id>; HttpOnly; Path=/; Max-Age=<SESSION_TTL>; SameSite=Lax` (+ `Secure` in production). Logout: same name, `Max-Age=0`. Now emitted by the gateway's GraphQL response instead of the REST response.

## Transient: per-request cookie buffer

A `WeakMap<Request, string[]>` in the gateway holds `Set-Cookie` strings produced by a mutation until the `onResponse` plugin writes them to the HTTP response. Not persisted; garbage-collected with the request.

No migrations required.
