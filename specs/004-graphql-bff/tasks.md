---
description: "Task list for GraphQL BFF — Single Entry Point"
---

# Tasks: GraphQL BFF — Single Entry Point

**Input**: Design documents from `/specs/004-graphql-bff/`

**Repo root**: `auth-session-system/` — paths relative to it.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 [P] Add `nanoid` (^5) to `graphql-gateway/package.json` dependencies

---

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 [P] Create `graphql-gateway/src/cookies.js`: a module `WeakMap<Request,string[]>`; `cookiesPlugin` = `{ onResponse({ request, response }) { for (c of store.get(request)||[]) response.headers.append('Set-Cookie', c) } }`; helpers `buildSessionCookie(sid)` and `clearSessionCookie()` (name from `COOKIE_NAME`, `HttpOnly; Path=/; SameSite=Lax`, `Max-Age=SESSION_TTL` / `0`, `Secure` when `NODE_ENV=production`); `seedRequest(request)` + `pushCookie(request, str)`
- [X] T003 [P] In `graphql-gateway/src/sessions.js`: add `createSession(user)` (nanoid sid → `SET session:<sid> {userId,email,name,role,permissions,createdAt} EX SESSION_TTL` + `SADD user_sessions:<userId>`; return sid) and `destroySession(sid)` (GET → `SREM` index → `DEL`), mirroring the auth service's key shapes
- [X] T004 In `graphql-gateway/src/index.js`: register `cookiesPlugin`; in the context factory seed the cookie store for the request and expose `setCookie(str)` (+ keep `sid`, `session`)

**Checkpoint**: gateway can create/destroy sessions and emit Set-Cookie from a resolver.

---

## Phase 3: User Story 1 - Auth via GraphQL (Priority: P1) 🎯 MVP

**Goal**: `login`/`logout` mutations establish/clear the session + cookie.

**Independent Test**: `login` mutation returns the user + Set-Cookie; `me` works with that cookie; wrong/unknown creds give identical UNAUTHENTICATED; `logout` clears it.

- [X] T005 [US1] In `graphql-gateway/src/schema.js`: add `login(email,password): User!` and `logout: Boolean!`. login → normalize email, `SELECT … FROM users WHERE email=$1`, `bcrypt.compare`; on success `createSession` + `ctx.setCookie(buildSessionCookie(sid))`, return user; on failure throw generic `UNAUTHENTICATED` (identical for unknown email / wrong password); missing field → `BAD_USER_INPUT`. logout → `destroySession(ctx.sid)` + `ctx.setCookie(clearSessionCookie())`, return true (no-op if no session)
- [X] T006 [US1] In `front-auth/lib/api.ts`: reimplement `login(email,password)` and `logout()` as GraphQL mutations via `gql()` (keep signatures); remove `AUTH_URL` and all REST `fetch` to the auth service; `GRAPHQL_URL` is the only origin

**Checkpoint**: sign-in/out fully through GraphQL; UI unchanged in behavior.

---

## Phase 4: User Story 2 - No public auth surface (Priority: P1)

**Goal**: The auth service is not reachable from the browser; client references a single origin.

**Independent Test**: `:4000` from host is refused; grep finds no `AUTH_URL`/`:4000` in the client.

- [X] T007 [US2] In `docker-compose.yml`: remove the `ports: ["4000:4000"]` mapping from `redis-auth-service` (internal-only); remove the `NEXT_PUBLIC_AUTH_URL` build arg from `front-auth`
- [X] T008 [P] [US2] In `front-auth/.env.example`: remove `NEXT_PUBLIC_AUTH_URL`

**Checkpoint**: only `:4001` is public; one origin in the client.

---

## Phase 5: Polish & Cross-Cutting

- [X] T009 [P] Rebuild + re-seed; run `specs/004-graphql-bff/quickstart.md` (login/logout via GraphQL, identical-failure, me/session, `:4000` refused, no client refs, 001–003 no-regression)
- [X] T010 [P] Spawn `code-reviewer` + `qa` on `cookies.js`/`sessions.js`/`schema.js`/`index.js` + `front-auth/lib/api.ts`; fix findings (focus: login failure parity, cookie attrs, no auth bypass)
- [X] T011 Update `DEVLOG.md` (Session 5) and `README.md` (single GraphQL entry; auth via mutations; `:4000` internal)

---

## Dependencies & Execution Order

- Setup (T001) → Foundational (T002–T004) → US1 (T005–T006) → US2 (T007–T008) → Polish.
- T002 ‖ T003 (different files); T004 needs T002.
- T005 needs T002+T003+T004; T006 needs T005 deployed to test but can be written in parallel.
- US2 (compose/env) is independent of US1 code but validated together.

### Parallel opportunities
- T002 ‖ T003 · T008 ‖ T007 · T009 ‖ T010.

---

## Implementation Strategy

- **MVP** = Setup + Foundational + US1: auth works through GraphQL (cookie set/cleared). Validate, then US2 removes the public auth port + client refs.
- Reuses the entire session/Redis/realtime stack; only the auth *entry* moves and one port is unpublished.

## Notes
- Cookie attributes must match today exactly (httpOnly, SameSite=Lax, TTL) so the existing `me`/session flow is unaffected.
- `login` failure must be identical for unknown-email vs wrong-password (no disclosure).
- auth-service stays (internal) for migrations + `npm run seed`.
