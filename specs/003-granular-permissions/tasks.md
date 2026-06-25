---
description: "Task list for Granular Permissions & Dynamic User Management"
---

# Tasks: Granular Permissions & Dynamic User Management

**Input**: Design documents from `/specs/003-granular-permissions/`

**Repo root**: `auth-session-system/` — paths relative to it.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 [P] Create `redis-auth-service/migrations/002_permissions.sql`: `ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}';`
- [X] T002 [P] Add `bcryptjs` (^2) to `graphql-gateway/package.json` dependencies

**Checkpoint**: schema migration ready; gateway can hash passwords.

---

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 [P] In `redis-auth-service/src/session.js`, include `permissions: user.permissions ?? []` in the session payload built by `createSession`
- [X] T004 [P] Create `graphql-gateway/src/auth.js`: `hasCapability(session, cap)` = `role==='admin' || (permissions||[]).includes(cap)`; `requireCapability(ctx, cap)` (throw FORBIDDEN); `requireAdmin(ctx)` (reuse/move from schema.js)
- [X] T005 In `graphql-gateway/src/sessions.js`: generalize to `patchUserSessions(userId, patch)` (merge `{role?,permissions?,name?}` into each live session, KEEPTTL, prune stale); add `invalidateUserSessions(userId)` (DEL each `session:<sid>` + clear the set) for delete

**Checkpoint**: session carries permissions; capability checks + session patch/invalidate available. Blocks all stories.

---

## Phase 3: User Story 1 - Granular capabilities enforced server-side (Priority: P1) 🎯 MVP

**Goal**: Capabilities stored, mirrored to session, and enforced on every user-management resolver.

**Independent Test**: Grant a non-admin only `users:list`; they can list but create/update/delete are FORBIDDEN; admin can do all.

- [X] T006 [US1] In `graphql-gateway/src/schema.js` typeDefs: add `permissions: [String!]!` to `User`; add `AdminUser { …, permissions, hasSession }`; extend `PermissionChange` with `permissions: [String!]!` and `deleted: Boolean!`; declare `createUser`/`updateUser`/`deleteUser`/`setUserPermissions`
- [X] T007 [US1] In `graphql-gateway/src/schema.js` resolvers (uses `auth.js`, `sessions.js`, `db.js`, `pubsub`, `bcryptjs`):
  - `me` returns `permissions`; `users` gated `users:list`, returns `permissions` + `hasSession` (reverse-index `EXISTS`)
  - `createUser` gated `users:create`: unique-email check, bcrypt hash, **force `role='user'` & `permissions='{}'` unless caller is admin**, INSERT RETURNING
  - `updateUser` gated `users:update`: UPDATE `name`, `patchUserSessions(id,{name})`, publish
  - `deleteUser` gated `users:delete`: atomic last-admin guard, DELETE, `invalidateUserSessions`, publish `{deleted:true}`
  - `setUserPermissions` admin-only: validate each ∈ known set, UPDATE `permissions`, `patchUserSessions(id,{permissions})`, publish
  - `setUserRole` (existing): also include `permissions` in published payload + `patchUserSessions`
  - all events carry `permissions` + `deleted`

**Checkpoint**: every resource enforces its capability server-side; admin implies all.

---

## Phase 4: User Story 2 - Dynamic, real-time UI (Priority: P2)

**Goal**: Components render by current capabilities and re-render live on change; deleted user logs out.

**Independent Test**: Grant/revoke `users:create` for a logged-in user → their create form appears/disappears within ~2s, no refresh; server enforcement matches.

- [X] T008 [US2] Extend `front-auth/lib/api.ts`: `me` query returns `permissions`; add `users()`, `createUser()`, `updateUser()`, `deleteUser()`, `setUserRole()`, `setUserPermissions()` helpers (variables, credentials include)
- [X] T009 [US2] Update `front-auth/lib/sse.ts`: `PermissionChange` gains `permissions: string[]` and `deleted: boolean`; subscription selection set includes them
- [X] T010 [US2] Create `front-auth/components/UserManagement.tsx`: takes `me`; renders sections gated by `me.permissions` (admin⇒all) — list (`users:list`), create form (`users:create`), per-row name edit (`users:update`), delete (`users:delete`)
- [X] T011 [US2] Update `front-auth/app/dashboard/page.tsx`: render `<UserManagement/>` below the dashboard card; subscribe `permissionChanged`; on own event re-fetch `me` (+ list) so components re-render; on own `{deleted:true}` → logout → `/login`

**Checkpoint**: UI adapts live to capabilities (SC-001); deleted user is logged out.

---

## Phase 5: User Story 3 - Admin user card with session data (Priority: P3)

**Goal**: Admin sees a card below the dashboard listing users + session data, with capability/role editors.

**Independent Test**: As admin, the card lists users with role/permissions/`hasSession` and toggles each capability + role.

- [X] T012 [US3] In `front-auth/components/UserManagement.tsx`, add the admin-only block (when `me.role==='admin'`): per-user capability checkboxes (`setUserPermissions`), role select (`setUserRole`), and session-data display (role, permissions, `hasSession`)

**Checkpoint**: admin card complete; toggles apply (US1) + reflect live (US2).

---

## Phase 6: Polish & Cross-Cutting

- [X] T013 [P] Apply migration `002_permissions.sql` to the running DB (or `down -v` clean), rebuild, re-seed; run `quickstart.md` (enforcement matrix, escalation guard, last-admin, delete-invalidation, SSE ≤2s)
- [X] T014 [P] Spawn `code-reviewer` + `qa` on gateway `schema.js`/`auth.js`/`sessions.js`, `session.js`, `UserManagement.tsx`, `dashboard/page.tsx`; fix findings (focus: escalation paths, capability gaps, SQL injection)
- [X] T015 Update `DEVLOG.md` (Session 4) and `README.md` (granular permissions + user-management card)

---

## Dependencies & Execution Order

- Setup (T001–T002) → Foundational (T003–T005) → US1 (T006–T007) → US2 (T008–T011) → US3 (T012) → Polish.
- `schema.js`: T006 (types) before T007 (resolvers).
- `UserManagement.tsx`: T010 (base) before T012 (admin block).
- US2/US3 depend on US1 resolvers existing.

### Parallel opportunities
- T001 ‖ T002; T003 ‖ T004; T013 ‖ T014.

---

## Implementation Strategy

- **MVP** = Setup + Foundational + US1 (capabilities enforced server-side). Validate enforcement via API, then layer US2 (live UI) and US3 (admin card).
- Reuses 002's session-mirror + pub/sub + SSE; the only new persistence is one `text[]` column.

## Notes
- Server-side capability checks are the security boundary; UI gating is convenience (SC-002).
- `createUser`/`updateUser` must NOT let a non-admin set role/permissions (escalation) — only the admin editors change authorization.
- `deleteUser` invalidates sessions + emits `deleted` so the client logs out.
