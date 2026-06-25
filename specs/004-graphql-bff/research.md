# Phase 0 Research: GraphQL BFF

## Decision 1 — Auth enters via GraphQL mutations on the gateway (absorb entry, reuse mechanics)

- **Decision**: Add `login`/`logout` mutations to the gateway. The gateway looks the user up in Postgres (it already has a `pg` pool), verifies with `bcryptjs` (already a dep from 003), and creates/destroys the opaque Redis session (it already reads/patches sessions). It does NOT proxy to the auth REST service.
- **Rationale**: The gateway already holds every dependency needed (pg, bcrypt, Redis, the reverse index). A GraphQL→REST internal hop would add a network call and the awkward job of forwarding a `Set-Cookie` from one response to another. Absorbing only the *entry* keeps one code path and one place that sets the cookie.
- **Alternatives**: Gateway proxies to auth-service `/login` internally and re-emits its `Set-Cookie` — rejected (extra hop + cookie re-forwarding for no benefit). Delete auth-service entirely — rejected (it still hosts migrations + the seed script; deleting is risky churn).

## Decision 2 — Setting cookies from GraphQL Yoga: per-request `WeakMap` + `onResponse` plugin

- **Decision**: A module-level `WeakMap<Request, string[]>`. The context factory seeds an entry for the request and exposes `ctx.setCookie(str)`; a Yoga `onResponse({ request, response })` plugin appends each stashed string as a `Set-Cookie` header.
- **Rationale**: Resolvers can't set HTTP response headers directly in GraphQL. Yoga's `onResponse` can, and it receives the same `request` object the context factory saw, so a `WeakMap` keyed by `request` reliably carries cookies from resolver → response without leaking across requests (auto-GC'd).
- **Alternatives**: Write to the node `res` via context — rejected (Yoga builds its own Fetch `Response`; raw-`res` header writes are not guaranteed to survive). A cookie library — unnecessary; the cookie string is a fixed template.

## Decision 3 — Session create/destroy moves into the gateway's `sessions.js`

- **Decision**: Add `createSession(user)` (nanoid sid → `SET session:<sid> {userId,email,name,role,permissions,createdAt} EX TTL`, `SADD user_sessions:<userId>`) and `destroySession(sid)` (read → `SREM` index → `DEL`) to the gateway, mirroring `redis-auth-service/src/session.js`.
- **Rationale**: The gateway is now the session writer for the login path. Keeping the same key shapes + reverse index means features 002/003 (live patch, invalidate, hasSession) keep working unchanged. `nanoid` is the only new dep.
- **Alternatives**: Import auth-service code — rejected (no shared package; services are independent images). Different sid scheme — rejected (must match existing sessions).

## Decision 4 — Cookie attributes identical to today

- **Decision**: `sid=<id>; HttpOnly; Path=/; Max-Age=<TTL>; SameSite=Lax` (+ `Secure` when `NODE_ENV=production`). Logout sends the same with `Max-Age=0`.
- **Rationale**: FR-006/007 — preserve exact cookie semantics so the gateway's `context` (which reads `sid` via GETEX) and the browser behave identically.

## Decision 5 — Remove the auth service's public port; trim the client

- **Decision**: Drop `ports: 4000:4000` from `redis-auth-service` in compose (internal-only). Remove `NEXT_PUBLIC_AUTH_URL` from the front (env + build arg) and delete all REST auth calls from `lib/api.ts`.
- **Rationale**: FR-004/005/008 — the browser can only reach the GraphQL origin; CORS/credentials involve one origin. The auth service stays on the internal network for seed/migrations only.
- **Alternatives**: Firewall/reverse-proxy rules — rejected (compose-level unpublish is the simplest faithful "not reachable from the browser").

## Resolved unknowns

| Topic | Resolution |
|-------|-----------|
| Where auth lives | gateway mutations (absorb entry, reuse mechanics) |
| Cookies from Yoga | WeakMap + `onResponse` plugin |
| Session create/destroy | added to gateway `sessions.js` (same keys), `nanoid` dep |
| Cookie attrs | identical to today |
| Auth service | unpublished (internal: migrations + seed only) |
| Client origins | single GraphQL origin; `AUTH_URL` removed |
