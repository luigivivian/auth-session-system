# auth-session-system

Login + Redis-backed opaque sessions, consumed by a Next.js dashboard via a GraphQL gateway. Three Dockerized services orchestrated by one compose file.

## Stack

- Node 20, **TypeScript everywhere**: Express 4 + Prisma 5 (internal write API), GraphQL Yoga 5 (public BFF gateway, layered + module-per-domain)
- ioredis 5 + Redis 7, Postgres 16
- Next.js 15 (App Router), React 19, TypeScript, **Tailwind CSS v4**
- Docker Compose

## Commands

```
docker compose up --build    # run everything (redis + postgres + 3 services)
docker compose down          # stop
docker compose exec -T redis-auth-service npm run seed   # seed default accounts

# redis-auth-service (TypeScript) local dev
npm install && npm run build   # prisma generate && tsc -> dist/
npm run dev                    # tsx watch src/index.ts
npm run typecheck              # tsc --noEmit

# graphql-gateway (TypeScript) local dev
npm install && npm run build   # tsc -> dist/
npm run dev                    # tsx watch src/index.ts
npm run typecheck              # tsc --noEmit

# front-auth (Next.js + Tailwind) local dev
npm install && npm run build   # next build (compiles Tailwind via @tailwindcss/postcss)
```

## Structure

```
auth-session-system/
  redis-auth-service/   Internal write API (TS + Prisma, no public port): owns ALL session + user WRITES
    prisma/schema.prisma          User model over the existing table (generate-only, never migrate)
    src/{app,index}.ts            Express assembly + bootstrap
    src/config/env.ts             zod-validated env (fail-closed)
    src/lib/                       prisma, redis, errors (AppError), password, async-handler
    src/middleware/                internal-auth (token gate), error-handler
    src/models/user.model.ts       DTO + toPublicUser
    src/services/                  auth, users, session, ratelimit (business + Prisma/Redis)
    src/controllers/  src/routes/  /internal/login|logout|users (zod shape-check, asyncHandler)
  graphql-gateway/      Public GraphQL BFF (:4001, TS): authz + reads + realtime; delegates every write
    src/{app,index}.ts             Yoga assembly + bootstrap
    src/config/env.ts              zod-validated env (fail-closed, INTERNAL_TOKEN ≥16)
    src/lib/                        redis, db, pubsub, cookies, errors
    src/services/                   authz (assertion guards), session.service, internal-client
    src/graphql/context.ts          per-request session resolve (GETEX TTL slide + freshenSession)
    src/graphql/schema.ts           merges per-module typeDefs[] + resolvers[]
    src/graphql/modules/{auth,user,dashboard,realtime}/  each: *.typedefs.ts + *.resolvers.ts
  front-auth/           Next.js + Tailwind v4: /login + protected /dashboard (talks GraphQL only)
    app/                            login + dashboard pages, globals.css (@theme tokens)
    components/                     ui.tsx (Card/Input/Button/Badge/Select primitives), UserManagement.tsx
  redis/users.acl       Redis ACL users     docker-compose.yml
```

## Architecture

Browser talks to **one** origin: the GraphQL gateway (`:4001`). The gateway is read-only on the data stores and delegates every write to the internal auth service over HTTP, authenticated by a shared `INTERNAL_TOKEN` header.

- **Login:** `login` mutation → gateway calls auth-service `/internal/login` → it verifies the password (constant-time), `SET session:<id> … EX ttl` in Redis, returns the `sid` → gateway sets the httpOnly `sid` cookie.
- **Reads:** `me`/`dashboard`/`users` resolve on the gateway from the cookie (`GETEX session:<id>` slides TTL) + a read-only Postgres role.
- **Writes (user CRUD, role/perms):** gateway enforces authz + validation, then calls the matching `/internal/*` endpoint; the auth service runs the Prisma write; the gateway publishes the realtime `permissionChanged` event.
- **Version-based invalidation:** a role/permission change bumps a **persistent** `user_gen:<userId>` counter (no per-session rewrite). Sessions carry the `gen` at mint; the gateway's `freshenSession` (in `services/session.service.ts`) re-reads role/name/permissions from Postgres only when the session's `gen` is behind — so a change takes effect with no re-login. Delete force-logs-out via `invalidateUserSessions` (active, immediate).
- **Least privilege:** gateway uses Postgres role `gateway_ro` (column-level SELECT, no `password_hash`); auth service uses `auth_rw` (DML on `users` only) via Prisma. Writes are physically separated from reads, enforced at the DB.

## Conventions

- Opaque session token, never JWT — server-side state in Redis, revoke by deleting the key.
- Session shape in Redis: `{ userId, email, name, role, permissions, gen, createdAt }`, key `session:<id>`, TTL from `SESSION_TTL`. `gen` drives version-based invalidation; `user_gen:<userId>` is a persistent counter (no TTL — a sliding session can outlive any TTL).
- redis-auth-service is TypeScript: `routes → controllers (zod) → services → Prisma`. Prisma is a typed query layer only (`prisma generate`, never `migrate`) so the SQL migrations + roles stay the source of truth. Errors are `AppError(code)` mapped to HTTP by `error-handler`.
- Cookie name from `COOKIE_NAME` (default `sid`), `httpOnly` + `sameSite=lax`, `secure` only when `NODE_ENV=production`.
- Only the gateway sets browser CORS (`origin=CORS_ORIGIN` + `credentials:true`); the auth service is internal (no CORS, no cookies). The frontend always fetches with `credentials:"include"`.
- The auth service is reachable only over the compose network; the gateway must present `x-internal-token: $INTERNAL_TOKEN`. Both services hard-fail at boot if the token is empty.
- GraphQL clients must send the `x-graphql-yoga-csrf` header (CSRF-prevention plugin) — front-auth's fetch and graphql-sse both do. A bare curl with a simple content-type and no header gets **403**.
- Login is rate-limited in the auth service (`src/services/ratelimit.service.ts`): per-email + per-IP sliding window in Redis, reset on success; over the cap returns `TOO_MANY_REQUESTS`.
- Redis uses ACL users (`redis/users.acl`, `default` off): `gateway` is read-only on `session:*`/`user_sessions:*` + pub/sub (only `getex` write-class verb, for TTL slide), `auth` is the only writer, `health` is PING-only. Gateway read-only is enforced at Redis, not convention. `6379`/`5432` are not published — use `docker compose exec` (Redis: `--user … --pass …`, not `-a`). NOTE: an `--aclfile` allows only `user` lines, no `#` comments.

## Key context

- Cross-port on `localhost` is same-site, so one cookie is shared by all three services in dev. In prod, put them behind one domain and set cookie `domain` explicitly.
- `NEXT_PUBLIC_*` vars are inlined at Next build time — they are passed as Docker build args, not just runtime env.
- User store is Postgres (`users` table, bcrypt hashes); seed default accounts with `npm run seed` in `redis-auth-service`.
- Demo creds: `admin@example.com / admin123`, `user@example.com / user123`.
- The Postgres roles live in `migrations/003_roles.sql` and run **only on a fresh `pgdata` volume** → `docker compose down -v` + re-seed when upgrading an existing DB.

## Environment

Each service has `.env.example`. Key vars: `REDIS_URL` (includes the password in compose), `DATABASE_URL` (gateway uses the `gateway_ro` role, auth uses `auth_rw`), `SESSION_TTL`, `CORS_ORIGIN`, `COOKIE_NAME`, `INTERNAL_TOKEN` (shared gateway↔auth secret), `AUTH_SERVICE_URL` (gateway→auth), and `NEXT_PUBLIC_GRAPHQL_URL` for the frontend. Compose also reads `REDIS_PASSWORD`/`POSTGRES_PASSWORD` (dev defaults) and the auth service honours `LOGIN_RL_WINDOW`/`LOGIN_RL_EMAIL_MAX`/`LOGIN_RL_IP_MAX`.

<!-- SPECKIT START -->
Active feature: **006-ts-rewrite** (redis-auth-service → TypeScript + Prisma, layered; Simplify #1 version-based invalidation). Done: 001 (Postgres users), 002 (realtime roles), 003 (granular permissions), 004 (GraphQL BFF single entry), 005 (write relocation + security hardening).
006 summary — the internal write API was rewritten from plain JS into layered TypeScript (`routes → controllers → services → Prisma`), same `/internal/*` HTTP contract. Prisma is generate-only (keeps the SQL migrations + roles). The advisory-lock last-admin guard now runs via Prisma `$transaction` + `pg_advisory_xact_lock(911)` in `services/users.service.ts`. Simplify #1: dropped `patchUserSessions`; a role/perm change bumps a persistent `user_gen:<userId>` counter and the gateway's `freshenSession` re-reads Postgres only when a session's `gen` is behind (delete still actively invalidates). Verified 13/13 incl. a live permission change with no re-login. Open: LOW review items (introspection-off in prod, security headers, query-depth cap), lockfiles.
005 summary — auth service exposes token-guarded `/internal/*` write endpoints (login/logout + user CRUD + role/perms) and is the only writer of Redis sessions + the `users` table; the gateway keeps authz + validation + pubsub + cookies and calls those endpoints via `src/internal-client.js`. Postgres roles `gateway_ro` (RO, no `password_hash`) / `auth_rw` (DML only) in `migrations/003_roles.sql` enforce the split at the DB. Verified (flow + auth-service-unreachable + write/hash-read DENIED `42501`).
Security hardening done: login rate-limit (`src/ratelimit.js`, ip+email sliding window, Redis counters written by the auth service), CSRF-prevention plugin on the gateway (clients send `x-graphql-yoga-csrf`), `6379`/`5432` host ports unpublished, bcrypt cost 12, and **Redis ACL** (`redis/users.acl`) that enforces the gateway as read-only on Redis (gateway `SET`/`INCR`/`DEL` → NOPERM; pub/sub + `getex` allowed) — verified 9/9 incl. a realtime round-trip. Remaining: optional lockfiles/`npm ci`, distinct prod ACL passwords.
Tech debt cleared: last-admin TOCTOU now serialized by a Postgres advisory lock (`db.js withAdminLock`, key 911) around `deleteUser`/`setUserRole`; the `user_sessions:<userId>` reverse index is pruned of dead sids on every login (`session.js pruneUserSessions`, which also writes the index before the session key so a failed write can't orphan a live session); logout is fail-safe (always clears the cookie, server cleanup best-effort + logged). Verified 5/5 incl. a concurrent two-admin demote leaving exactly one admin.
<!-- SPECKIT END -->
