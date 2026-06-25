# Dev Log

## Working State
**Session:** 8 | **Date:** 2026-06-22

### Active Task
**Front-auth Tailwind redesign + graphql-gateway → TypeScript (modular).** COMPLETE.
- [x] **front-auth panel redesign** on Tailwind CSS v4 (`@tailwindcss/postcss` + `postcss.config.mjs`; `globals.css` = `@import "tailwindcss"` + `@theme` color tokens ink/muted/surface/brand). New `components/ui.tsx` primitives (Card/Input/Field/Button/Select/Badge) reused across login + dashboard + UserManagement. Only markup/styling changed — all data logic (GraphQL calls, permission gating) preserved.
- [x] **Removed legacy `app/admin/page.tsx`** — superseded by `UserManagement` in the dashboard, linked nowhere. Build routes now `/`, `/login`, `/dashboard`.
- [x] code review (sonnet) → applied a11y wins: `aria-label`s on placeholder-only create-user inputs + on the icon-less Delete/Rename buttons. Verified `accent-brand` resolves in the built CSS. (Prefilled demo creds left as-is — intentional demo UX.)
- [x] **graphql-gateway → TypeScript**, layered + module-per-domain (mirrors redis-auth-service). `routes`-equivalent is `graphql/modules/*`; each module owns `*.typedefs.ts` (`extend type Query/Mutation/Subscription`) + `*.resolvers.ts`. `schema.ts` merges `typeDefs[]`+`resolvers[]` via `createSchema`; `base.typedefs.ts` holds root placeholders (`_empty`).
  - `config/env.ts` (zod, fail-closed, `INTERNAL_TOKEN`≥16, `TRUST_PROXY` strict `=== "true"`); `lib/{redis,db,pubsub,cookies,errors}`; `services/{authz,session.service,internal-client}`; `graphql/{context,schema}`; `app.ts`+`index.ts`.
  - authz via TS **assertion guards** (`requireAuth/Admin/Capability` narrow `ctx.session`). internal-client still masks the write API's raw errors → static GraphQL codes.
  - Multi-stage `node:20-alpine` Dockerfile (build → `tsc` → prune → run `dist`). NODE_ENV left unset so the dev cookie isn't marked Secure over plain HTTP. Removed all 9 old `src/*.js`.
- [x] code review (sonnet) → added missing `subscribeClient` error handler in `pubsub.ts` (parity with publishClient; avoids a crash on a dropped Redis sub). Other flagged items were faithful-to-original or already covered by `noUncheckedIndexedAccess`.
- [x] **Verified:** gateway `typecheck` + `build` clean; full `down -v` rebuild + **13/13** integration (`.tmp/v2-verify.sh`) green on the TS gateway; live smoke — merged schema exposes all module fields, login→me→users works, bad creds masked `UNAUTHENTICATED`, CSRF still enforced. front-auth Docker image rebuilds with Tailwind; container serves the redesign.

### Key Files (current shape)
**`graphql-gateway/src/graphql/schema.ts`** — merges per-module `typeDefs[]` + `resolvers[]` (`createSchema<GraphQLContext>`); modules under `graphql/modules/{auth,user,dashboard,realtime}/`.
**`graphql-gateway/src/services/authz.ts`** — `hasCapability` + assertion guards `requireAuth/Admin/Capability` (narrow `ctx` to `AuthedContext`).
**`graphql-gateway/src/graphql/context.ts`** — per-request: cookie parse → `GETEX` TTL slide → `freshenSession`; `clientIp` honours XFF only under `TRUST_PROXY`.
**`graphql-gateway/src/services/internal-client.ts`** — typed HTTP client to the write API; maps error codes → static GraphQL errors (never leaks raw strings).
**`front-auth/components/ui.tsx`** — Tailwind primitives (Card/Input/Field/Button/Select/Badge) shared by all panel surfaces.

### Decisions (active)
- Gateway modules are SDL-slice + resolver pairs merged at boot (`extend type` + `_empty` base). Keeps queries/mutations grouped by domain, not in one 245-line file.
- TS assertion guards do the authz narrowing so resolvers read `ctx.session.*` without null checks after the guard call.
- Gateway Dockerfile does NOT set `NODE_ENV=production` (unlike auth-service) — that would mark the session cookie `Secure`, which breaks the plain-HTTP localhost dev stack. Harden in real deploys (behind TLS).
- front-auth: small `ui.tsx` primitive set is justified (inputs/buttons repeat across 3+ surfaces) — avoids 200-char className duplication.

### Next Steps
1. Optional: commit lockfiles + `npm ci` for all three TS services; per-user distinct ACL/role passwords + real secrets for prod; still-open LOW items (introspection off in prod, security headers, query-depth cap on the gateway).

### Watch Out
- **Gateway is now TS**: `npm run build` (`tsc -> dist/`) before `npm start`; `npm run dev` = `tsx watch`. The Docker build compiles in a builder stage. No more `node src/index.js`.
- **NodeNext imports** need `.js` extensions in TS source; `ioredis` must be imported as `import { Redis } from "ioredis"` (named), not default.
- Gateway cookie is **not Secure in dev** by design (NODE_ENV unset). Do not force `NODE_ENV=production` in compose/Dockerfile without TLS or login breaks.
- **Version-based invalidation**: `user_gen:<userId>` is PERSISTENT (no TTL) on purpose — do not add an expiry, or a sliding session could read a stale snapshot as fresh after a demotion.
- **003_roles.sql + citext/users migrations run only on a FRESH `pgdata` volume** → `docker compose down -v` + re-seed when upgrading.
- **CSRF**: clients must send `x-graphql-yoga-csrf`. A POST with a *simple* content-type and no header gets **403**; `application/json` is non-simple so it's allowed (forces preflight) — that is not a bypass.
- **Tailwind v4**: front-auth needs `@tailwindcss/postcss` + `postcss.config.mjs`; custom utilities (`text-ink`, `bg-surface`, `bg-brand`, …) come from the `@theme` block in `globals.css`. Docker `npm install` must pull devDeps (don't set `NODE_ENV=production` before `next build`).
- Last-admin writes serialize on advisory lock key 911 (Prisma `$transaction`). Self-demotion allowed; caps drop on the next request via gen bump.

---
---

## Session Archive

### Session 7 — 2026-06-22: redis-auth-service → TypeScript + Prisma + version-based invalidation
**What we did:** Rewrote the internal write API from plain JS into layered TypeScript (`routes → controllers (zod) → services → Prisma`), same `/internal/*` contract. Prisma is generate-only (SQL migrations + roles stay authoritative). Simplify #1: dropped `patchUserSessions`; a role/perm change now bumps a persistent `user_gen:<userId>` counter and the gateway's `freshenSession` re-reads Postgres only when a session's `gen` is behind (delete still actively invalidates). Multi-stage `node:20-slim` Dockerfile. Reviewed (sonnet) → made `user_gen` persistent, `INTERNAL_TOKEN` ≥16. Verified 13/13 incl. live perm change with no re-login.
**Files:** redis-auth-service/src/{app,index}.ts, config/env.ts, lib/*, middleware/*, services/{auth,users,session,ratelimit}.ts, controllers/*, routes/*, prisma/schema.prisma, Dockerfile; graphql-gateway/src/sessions.js (freshenSession).
**Decisions:** Prisma as typed query layer only; one persistent counter bump replaces the O(n) session patch; advisory-lock last-admin guard via Prisma `$transaction`.

### Session 6 — 2026-06-22: Write relocation + full security hardening
**What we did:** Moved ALL writes from the gateway into the internal auth service (gateway read-only, delegates via `internal-client.js`). Added least-privilege Postgres roles (`gateway_ro` no-hash, `auth_rw` DML-only) and a Redis ACL (gateway read-only + pub/sub, `auth` sole writer) — read/write split enforced at both stores. Hardening: login rate-limit (ip+email), CSRF-prevention plugin, Redis password + unpublished host ports, bcrypt 12. Cleared pre-existing debts: last-admin TOCTOU (advisory lock), reverse-index pruning, fail-safe logout. Reviewed (sonnet) across 3 rounds; verified (13/13 flow, 9/9 ACL incl. realtime + write-denial, 5/5 debts incl. concurrent two-admin demote).
**Files:** graphql-gateway/src/{internal-client,schema,sessions,index,cookies}.js, redis-auth-service/src/{index,users,session,ratelimit,db}.js, redis/users.acl, redis-auth-service/migrations/003_roles.sql, docker-compose.yml.
**Decisions:** single public origin; authz stays in gateway; least-privilege enforced at the DB/Redis (`42501`/NOPERM); advisory lock for admin-count writes. (Session 7 then rewrote the write service in TS+Prisma and replaced patchUserSessions with version-based invalidation.)

### Session 5 — 2026-06-22: GraphQL BFF single entry (spec-kit 004)
**What we did:** spec-kit 004-graphql-bff (11 tasks). login/logout became gateway GraphQL mutations setting/clearing the httpOnly `sid` via a per-request WeakMap + Yoga `onResponse` plugin; session create/destroy moved into gateway `sessions.js`; auth-service port unpublished; front-auth dropped `AUTH_URL`/`:4000`. Review fix: `DUMMY_HASH` timing parity on unknown email. Validated 8/8.
**Files:** graphql-gateway/{schema.js,cookies.js,sessions.js,index.js}, front-auth/lib/api.ts, docker-compose.yml, specs/004-graphql-bff/*.
**Decisions:** Gateway absorbs the auth entry; single public origin `:4001`; cookies via per-request WeakMap. (Session 6 later moved the WRITES back out to the auth service for least-privilege — see Working State.)

### Session 1 — 2026-06-21: Initial scaffold
**What we did:** Built three Dockerized services — Express auth (opaque Redis sessions + httpOnly cookie), GraphQL Yoga gateway (validates sessions), Next.js dashboard — plus compose and docs.
**Files:** docker-compose.yml, redis-auth-service/*, graphql-gateway/*, front-auth/*, README/CLAUDE/DEVLOG.
**Decisions:** Opaque session token, httpOnly cookie, gateway-as-validator, parent folder for single-command compose.

### Session 2 — 2026-06-21: DB-backed user store (spec-kit)
**What we did:** Ran full spec-kit flow (specify→plan→tasks→implement) for feature 001-db-user-store. Added Postgres 16 to compose, `pg`-backed `users.js`, fail-safe `/login`, idempotent seed, regression test. Code review applied (verifyPassword throw → 401 not 500; async bcrypt). Validated end-to-end: 5/5 tests, restart durability, postgres-down→500→recovery.
**Files:** docker-compose.yml, redis-auth-service/{src/db.js,src/users.js,src/index.js,scripts/seed.js,migrations/001_users.sql,Dockerfile,package.json,test/login.test.js}, specs/001-db-user-store/*.
**Decisions:** Plain Postgres (Supabase via DATABASE_URL swap), no ORM, keep users.js signatures for minimal diff.

### Session 3 — 2026-06-21: Real-time permissions panel (spec-kit) + hardening
**What we did:** spec-kit flow for 002-realtime-permissions (18 tasks). Gateway gained `pg` + GraphQL `users`/`setUserRole`/`permissionChanged` (SSE) with Redis pub/sub; auth-service got a `user_sessions:<userId>` reverse index so role changes rewrite live sessions; front-auth got an `/admin` panel + `graphql-sse` live updates on dashboard. Applied atomic last-admin guard. Hardening: node-direct CMD, graceful SIGTERM, restart policies. Validated: non-admin FORBIDDEN, LAST_ADMIN, NOT_FOUND, live session w/o re-login, SSE event pushed, durability. (code-reviewer subagent down — 529; reviewed manually.)
**Files:** graphql-gateway/{src/schema.js,sessions.js,pubsub.js,db.js,package.json,Dockerfile}, redis-auth-service/{src/session.js,index.js,Dockerfile}, front-auth/{app/admin/page.tsx,app/dashboard/page.tsx,lib/api.ts,lib/sse.ts,package.json}, docker-compose.yml, specs/002-realtime-permissions/*.
**Decisions:** SSE subscriptions (no WS server) + Redis pub/sub; per-subscriber filter for privacy; mutation in gateway with own pg pool.

### Session 4 — 2026-06-21: Granular permissions & dynamic user management (spec-kit)
**What we did:** spec-kit flow for 003-granular-permissions (15 tasks). Added `users.permissions text[]` (migration 002) mirrored into the session; gateway capability-gated CRUD (`users`/`createUser`/`updateUser`/`deleteUser`) + admin-only `setUserRole`/`setUserPermissions`; `hasCapability` (admin⇒all); `deleteUser` invalidates sessions + `deleted` event; front-auth `<UserManagement/>` card below the dashboard that shows/hides by capability and re-renders live. code-reviewer ran: applied 4 fixes (subscription re-reads live session for revocation; `userHasSession` prunes stale; self-delete guard; create validates perms). Validated: enforcement matrix, escalation blocked, last-admin, delete-invalidation, SSE ≤2s.
**Files:** graphql-gateway/{src/schema.js,auth.js,sessions.js,package.json}, redis-auth-service/{src/session.js,migrations/002_permissions.sql}, front-auth/{components/UserManagement.tsx,app/dashboard/page.tsx,lib/api.ts,lib/sse.ts,app/globals.css}, specs/003-granular-permissions/*.
**Decisions:** capability `text[]` mirrored to session; admin⇒all; capability-gated CRUD vs admin-only authz editing (no self-escalation); gateway hashes new-user passwords.

### Session 5 — 2026-06-22: GraphQL BFF — single entry point (spec-kit)
**What we did:** spec-kit flow for 004-graphql-bff (11 tasks). Moved `login`/`logout` to gateway GraphQL mutations; gateway sets/clears the httpOnly cookie via a per-request WeakMap + Yoga `onResponse` plugin (`cookies.js`); session create/destroy moved into gateway `sessions.js` (`nanoid`). Unpublished `redis-auth-service` :4000 (internal: migrations + seed); front-auth dropped `NEXT_PUBLIC_AUTH_URL` and all `:4000` calls → single GraphQL origin. code-reviewer ran: applied timing-parity fix (bcrypt vs `DUMMY_HASH` on unknown email). Validated: login/logout via GraphQL, identical failures, me/session, `:4000` refused, GraphQL-only client, 001–003 no-regression.
**Files:** graphql-gateway/{src/cookies.js,sessions.js,schema.js,index.js,package.json}, front-auth/{lib/api.ts,.env.example,Dockerfile}, docker-compose.yml, specs/004-graphql-bff/*.
**Decisions:** gateway absorbs auth entry (reuses session mechanics); auth-service internal-only; cookies via onResponse plugin; one public origin.

## Milestones
- [x] Scaffold all three services + compose
- [x] Verified end-to-end login → dashboard
- [x] Real DB-backed user store (feature 001-db-user-store)
- [x] Real-time permissions panel (feature 002-realtime-permissions)
- [x] Granular permissions & dynamic user management (feature 003-granular-permissions)
- [x] GraphQL BFF — single entry point (feature 004-graphql-bff)

## Code review (Session 1, code-reviewer subagent)
**Applied:**
- Gateway `dashboard` now throws `GraphQLError` with `extensions.code = UNAUTHENTICATED` instead of a bare `Error` — auth failures distinguishable from Redis/parse errors.
- Sliding session TTL: gateway uses `GETEX session:<id> EX SESSION_TTL` so active users stay logged in (added `SESSION_TTL` to gateway env + compose).

## Technical Debt & Future Ideas
- **Lockfiles**: no `package-lock.json` committed; Dockerfiles use `npm install` (can't use `npm ci` without a lockfile). Generate lockfiles, then switch to `npm ci` for reproducible builds.
- **Logout robustness**: `/logout` clears the cookie even if `redis.del` fails (session could live until TTL). Return 500 on Redis failure if hardening for prod.
- **NEXT_PUBLIC_* = localhost**: baked at build time; correct for local compose only. For remote deploy, override the front-auth build args with the public host.
- **Login form**: password field is pre-filled with the demo password for convenience — remove before any non-demo use.
