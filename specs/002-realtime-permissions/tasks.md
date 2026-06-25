---
description: "Task list for Real-Time Permissions Panel"
---

# Tasks: Real-Time Permissions Panel

**Input**: Design documents from `/specs/002-realtime-permissions/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/graphql-permissions.md, quickstart.md

**Repo root**: `auth-session-system/` — paths relative to it.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 [P] Add `pg` (^8) and `@graphql-yoga/redis-event-target` (^3) to `graphql-gateway/package.json`
- [X] T002 [P] Add `graphql-sse` (^2) to `front-auth/package.json`
- [X] T003 Add `DATABASE_URL: postgres://auth:auth@postgres:5432/auth` and `depends_on: postgres (condition: service_healthy)` to the `graphql-gateway` service in `docker-compose.yml`

**Checkpoint**: gateway can reach Postgres; deps available.

---

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T004 [P] In `redis-auth-service/src/session.js`, maintain reverse index `user_sessions:<userId>`: on `createSession` `SADD` the sid + `EXPIRE` the set to `SESSION_TTL`; on `destroySession` read `session:<sid>` first to get userId, then `SREM` the sid (and `DEL` the session as today)
- [X] T005 [P] Create `graphql-gateway/src/db.js`: `pg.Pool` from `DATABASE_URL` + `query(text, params)` + `pool.on('error', …)` (same pattern as auth-service)
- [X] T006 [P] Create `graphql-gateway/src/pubsub.js`: `createPubSub` with `createRedisEventTarget` using two ioredis clients (publish + subscribe) on `REDIS_URL`; export the pubsub instance
- [X] T007 Create `graphql-gateway/src/sessions.js`: `applyRoleToUserSessions(userId, role)` — `SMEMBERS user_sessions:<userId>`, for each sid `GET session:<sid>`; if present rewrite JSON `role` and `SET … KEEPTTL`; if absent `SREM` the stale sid

**Checkpoint**: building blocks (DB write, pub/sub, live-session rewrite, reverse index) ready. Blocks all user stories.

---

## Phase 3: User Story 1 - Admin changes a user's permissions, takes effect immediately (Priority: P1) 🎯 MVP

**Goal**: Admin-only `users` query + `setUserRole` mutation that persists, rewrites live sessions, publishes an event; minimal admin page to drive it.

**Independent Test**: As admin, `setUserRole(user→admin)`; the user's existing session reports the new role via `me` without re-login; as non-admin the mutation is FORBIDDEN.

- [X] T008 [US1] In `graphql-gateway/src/schema.js`: add `AdminUser` + `PermissionChange` types; `users` query (throw `FORBIDDEN` unless `ctx.session.role==='admin'`, `SELECT id,email,name,role`); `setUserRole(userId,role)` mutation — admin gate, validate `role ∈ {admin,user}`, last-admin guard (`SELECT count(*) WHERE role='admin'`), `UPDATE users SET role`, call `applyRoleToUserSessions`, `pubsub.publish('permissionChanged', payload)`, return updated `AdminUser`
- [X] T009 [US1] Wire `graphql-gateway/src/index.js`: import `pubsub`, add it (and `db`) into Yoga `context`; keep cookie→session context; confirm SSE subscriptions enabled (Yoga default)
- [X] T010 [US1] Extend `front-auth/lib/api.ts` with `adminUsers()` (query) and `setUserRole(userId, role)` (mutation) helpers using existing `gql()` (credentials include)
- [X] T011 [US1] Create `front-auth/app/admin/page.tsx`: admin-only (redirect non-admins via `me.role`), list users, per-row role `<select>` calling `setUserRole`; add an "Admin" link on `/dashboard` shown only when `role==='admin'`

**Checkpoint**: role changes persist + apply to live sessions; panel works (manual reload to see others' changes).

---

## Phase 4: User Story 2 - Affected user's screen updates in real time (Priority: P2)

**Goal**: Push changes to the affected user's dashboard live, no refresh.

**Independent Test**: User on `/dashboard`; admin changes their role; dashboard role updates within ~2s without reload.

- [X] T012 [US2] In `graphql-gateway/src/schema.js`: add `permissionChanged` subscription — subscribe to pubsub, server-side filter (admin → all; non-admin → only events where `userId===ctx.session.userId`); require authenticated context
- [X] T013 [US2] Create `front-auth/lib/sse.ts`: `graphql-sse` `createClient({ url: GRAPHQL_URL, credentials: 'include' })` + `subscribePermissionChanged(onEvent)` helper
- [X] T014 [US2] Update `front-auth/app/dashboard/page.tsx`: on mount subscribe via `sse.ts`; on event for the current user, update the displayed role live and toggle the admin link; unsubscribe on unmount

**Checkpoint**: affected user sees live role change without refresh (SC-001).

---

## Phase 5: User Story 3 - The panel stays live (Priority: P3)

**Goal**: Admin panel list updates live as changes happen.

**Independent Test**: Open `/admin` in two places; change a role in one; the other updates without refresh.

- [X] T015 [US3] Update `front-auth/app/admin/page.tsx`: subscribe to `permissionChanged` (admin gets all) and patch the in-memory user list on each event

**Checkpoint**: multi-admin panel converges live.

---

## Phase 6: Polish & Cross-Cutting

- [X] T016 [P] Run `specs/002-realtime-permissions/quickstart.md` (admin-only gates, promote/demote, live-session-without-relogin, last-admin guard, SSE event ≤2s, restart durability)
- [X] T017 [P] Spawn `code-reviewer` + `qa` on changed files (gateway schema/sessions/pubsub/db, session.js index, admin/dashboard pages, sse.ts); fix findings
- [X] T018 Update `DEVLOG.md` (Session 3) and `README.md` (admin panel + `/admin` route, realtime via SSE)

---

## Dependencies & Execution Order

- Setup (T001–T003) → Foundational (T004–T007) → US1 (T008–T011) → US2 (T012–T014) → US3 (T015) → Polish.
- **Within gateway `schema.js`**: T008 (query+mutation) before T012 (subscription) — same file.
- **Within `app/admin/page.tsx`**: T010/T011 (create) before T015 (add subscription) — same file.
- US2 depends on US1 (mutation must publish before a subscription has anything to show).

### Parallel opportunities
- T001 ‖ T002 (different package.json files)
- T004 ‖ T005 ‖ T006 (auth session.js, gateway db.js, gateway pubsub.js — distinct files)
- T016 ‖ T017 in Polish

---

## Implementation Strategy

- **MVP** = Setup + Foundational + US1 (admin can change roles, applies to live sessions). Validate, then add US2 (the real-time push) and US3 (live panel).
- Subscriptions are SSE on the existing `/graphql` (cookie-authed) — no new port.

## Notes
- All authz server-side; subscription filtered per subscriber (FR-011).
- Reverse index makes "no re-login" possible; stale sids self-prune on rewrite.
