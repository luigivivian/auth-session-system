# Implementation Plan: GraphQL BFF — Single Entry Point

**Branch**: `004-graphql-bff` | **Date**: 2026-06-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-graphql-bff/`

## Summary

Make the gateway the only browser-facing backend. Add `login(email,password)` and `logout` GraphQL mutations that create/destroy the opaque Redis session and set/clear the same httpOnly `sid` cookie the auth REST service used to. The gateway sets cookies on its HTTP response via a small Yoga `onResponse` plugin (cookie strings stashed per-request in a `WeakMap`). The front-auth client drops `NEXT_PUBLIC_AUTH_URL` and all direct calls to `:4000`, using the single GraphQL origin for everything. The `redis-auth-service` port is unpublished (internal-only; it remains the holder of migrations + the seed script). Everything else (session shape, capabilities/roles, realtime, last-admin) is unchanged.

## Technical Context

**Language/Version**: Node 20 (gateway), Next.js 15 (front-auth)

**Primary Dependencies**: existing gateway deps (`graphql-yoga`, `pg`, `ioredis`, `bcryptjs`, `@graphql-yoga/redis-event-target`); **add `nanoid`** to the gateway (generate the opaque sid)

**Storage**: unchanged — Postgres `users`, Redis `session:<sid>` + `user_sessions:<userId>` + pub/sub

**Testing**: `node:test` HTTP/SSE against the running stack; quickstart

**Target Platform**: Docker Compose

**Project Type**: Web (gateway now the single public backend)

**Performance Goals**: login latency comparable to today (one DB lookup + bcrypt compare)

**Constraints**: browser hits only the GraphQL origin (FR-004/005/008); identical credential strength (FR-006); session unchanged (FR-007); no regression (FR-009)

**Scale/Scope**: 2 new mutations + a cookie plugin in the gateway; unpublish one port; trim the front client. No DB change.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution is the unratified template — default gates:

- **Security**: PASS — shrinks the public attack surface to one endpoint; cookie stays `httpOnly`; bcrypt verification reused as-is; generic login failure (no field disclosure).
- **Simplicity**: PASS — reuses the existing session/Redis machinery; login/logout are thin resolvers; one cookie plugin; one new dep (`nanoid`). The auth service stays for seed/migrations rather than a risky deletion.
- **No regression**: PASS — session shape, capability/role enforcement, realtime, and last-admin guard untouched; only the auth entry path moves.

No violations → Complexity Tracking omitted.

## Project Structure

### Documentation (this feature)

```text
specs/004-graphql-bff/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── graphql-auth.md
└── tasks.md            # /speckit-tasks (not here)
```

### Source Code (repo root = auth-session-system/)

```text
graphql-gateway/
├── src/
│   ├── cookies.js      # NEW — WeakMap cookie store + onResponse plugin + buildSessionCookie/clearCookie
│   ├── sessions.js     # MODIFIED — add createSession(user) and destroySession(sid)
│   ├── schema.js       # MODIFIED — add login/logout mutations (login: lookup+bcrypt+createSession+setCookie; logout: destroy+clearCookie)
│   └── index.js        # MODIFIED — register the cookies plugin; expose setCookie + sid in context
└── package.json        # MODIFIED — add nanoid

redis-auth-service/
└── (unchanged code; now internal-only — keeps migrations/ + scripts/seed.js)

front-auth/
├── lib/api.ts          # MODIFIED — remove AUTH_URL + REST login/logout; add login/logout GraphQL mutations; GraphQL is the only origin
└── .env.example        # MODIFIED — drop NEXT_PUBLIC_AUTH_URL

docker-compose.yml      # MODIFIED — remove redis-auth-service published port (4000); drop the front-auth NEXT_PUBLIC_AUTH_URL build arg
```

**Structure Decision**: The gateway absorbs the *entry* for auth (login/logout mutations) while reusing the exact session mechanics; it does not duplicate the user store (it already queries Postgres and writes Redis sessions from feature 003). The `redis-auth-service` is kept but unpublished — it still owns `migrations/` (bind-mounted to Postgres initdb) and `scripts/seed.js` (`docker compose run`), so nothing is lost, but it is no longer reachable from the browser. Cookies are set from GraphQL via a per-request `WeakMap` + Yoga `onResponse` plugin (the reliable way to attach `Set-Cookie` to a Yoga response).

## Complexity Tracking

No constitution violations — section intentionally empty.
