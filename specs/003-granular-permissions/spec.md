# Feature Specification: Granular Permissions & Dynamic User Management

**Feature Branch**: `003-granular-permissions`

**Created**: 2026-06-21

**Status**: Draft

**Input**: User description: "Below the dashboard, when admin, show a card listing users with their session data. Admin edits separate per-user permissions for dynamically-loaded screens (list/create/update/delete users). Each is a separate permission, reflects in real time, and shows/hides components by available permission. Each route also validates the session's permission for the resource."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Granular capabilities, enforced server-side (Priority: P1)

An admin grants a user a specific capability (e.g. "list users" or "update users"), independent of any other capability. Every user-management action checks the caller's own capability on the server: someone with "list" but not "delete" can list but is refused if they attempt a delete, even by calling the resource directly.

**Why this priority**: This is the security core — capabilities only matter if they are enforced server-side. Without it, hiding UI is theater. Independently valuable: real access control over user CRUD.

**Independent Test**: Grant a non-admin only "list users"; confirm they can list but are refused create/update/delete at the resource level (bypassing the UI). Admin (implicitly all capabilities) can do all four.

**Acceptance Scenarios**:

1. **Given** a user granted only "list users", **When** they request the user list, **Then** it succeeds; **When** they attempt to create/update/delete a user, **Then** each is rejected.
2. **Given** a user with no capabilities, **When** they attempt any user-management action, **Then** all are rejected.
3. **Given** an admin, **When** they perform any of list/create/update/delete, **Then** all succeed (implicit full capabilities).
4. **Given** a non-admin granted "create users", **When** they create a user, **Then** it succeeds — capability, not role, governs the resource.

---

### User Story 2 - The UI adapts to capabilities in real time (Priority: P2)

A user sees exactly the management screens and controls their capabilities allow. When an admin changes that user's capabilities, the screens and controls appear or disappear on the user's screen within a couple of seconds — no refresh.

**Why this priority**: The dynamic, real-time experience the request centers on. Builds on US1 (capabilities exist and are enforced) and on feature 002's live delivery.

**Independent Test**: With a user's screen open, grant then revoke "create users"; the create form appears, then disappears, live without reload — and the server enforcement matches at each moment.

**Acceptance Scenarios**:

1. **Given** a user without "create users" viewing the app, **When** an admin grants it, **Then** the create-user component appears within ~2s without refresh.
2. **Given** a user with "delete users" on the management screen, **When** an admin revokes it, **Then** the delete control disappears live, and a delete attempted in a stale tab is still refused server-side.
3. **Given** a user with no management capabilities, **When** they view the app, **Then** they see only the base dashboard (no management components).

---

### User Story 3 - Admin user-listing card with session data (Priority: P3)

When the signed-in user is an admin, a card appears below the dashboard listing all users together with their session data (role, current capabilities, and whether they have an active session), and serving as the entry point to edit each user's capabilities.

**Why this priority**: The operator's at-a-glance view and the editor's home. Useful, but the capability model (US1) and live UI (US2) deliver value first.

**Independent Test**: Sign in as admin; confirm a card below the dashboard lists users with role, capabilities, and session status, and lets the admin toggle each capability.

**Acceptance Scenarios**:

1. **Given** an admin on the dashboard, **When** the page loads, **Then** a card below it lists users with their session data.
2. **Given** a non-admin on the dashboard, **When** the page loads, **Then** the card is not shown.
3. **Given** the admin toggles a capability in the card, **When** the change is saved, **Then** it is applied (US1 enforcement) and reflected live (US2).

---

### Edge Cases

- **Capability revoked mid-action**: a user on a screen whose capability is revoked loses the component live; an in-flight request from a stale tab is still rejected server-side.
- **Capability-based, not role-based**: granting "create users" to a non-admin lets them create users; revoking it removes the ability regardless of role.
- **Deleting an online user**: their active sessions are invalidated and their UI returns to sign-in.
- **Last admin**: cannot be demoted or deleted (administration can never be locked out).
- **Duplicate email on create**: rejected.
- **Forbidden response privacy**: a caller lacking a capability gets a generic refusal that does not reveal whether the target resource/user exists.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each user MUST have an independent set of capabilities, at minimum `users:list`, `users:create`, `users:update`, `users:delete`, each grantable/revocable on its own.
- **FR-002**: Only an admin MAY open the permission editor and grant or revoke capabilities.
- **FR-003**: A user's capabilities MUST be carried in their active session and updated in place when changed, taking effect without re-login (reuses feature 002's live-session mechanism).
- **FR-004**: Each user-management resource MUST validate the matching capability from the caller's session server-side — list↔`users:list`, create↔`users:create`, update↔`users:update`, delete↔`users:delete` — and reject requests lacking it, regardless of the UI.
- **FR-005**: Admins MUST implicitly hold all capabilities.
- **FR-006**: The UI MUST render each management screen/component only when the current user holds the matching capability.
- **FR-007**: When a user's capabilities change, the set of components shown MUST update in real time within ~2s, with no page refresh.
- **FR-008**: When the signed-in user is an admin, a card below the dashboard MUST list all users with their session data (role, current capabilities, active-session status).
- **FR-009**: Creating a user MUST capture the data needed to sign in (unique email, name, initial password, role) and persist it so the new user can sign in.
- **FR-010**: Updating a user MUST allow changing editable fields (name, role, capabilities) and persist them.
- **FR-011**: Deleting a user MUST remove the account and invalidate that user's active sessions.
- **FR-012**: A refusal for a missing capability MUST be generic and MUST NOT disclose whether the target resource/user exists.
- **FR-013**: The system MUST retain last-admin protection — the final admin cannot be demoted or deleted.
- **FR-014**: A user MUST receive only their own capability updates in real time; admins MAY observe all (consistent with feature 002 channel privacy).

### Key Entities *(include if feature involves data)*

- **User Account** (existing): gains a **capabilities** set (independent named permissions). Retains `role` (admin/user); admin implies all capabilities.
- **Capability**: a named permission string scoping one action on one resource (e.g. `users:create`). Fixed known set for v1, extensible.
- **Permission Change Event** (extending feature 002): now carries the user's new capabilities (and role) so clients can re-render live.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A capability change reflects on the affected user's screen within 2 seconds without refresh in ≥95% of cases.
- **SC-002**: 100% of user-management requests lacking the matching capability are rejected server-side, even when the UI is bypassed.
- **SC-003**: A user created through the panel can sign in successfully.
- **SC-004**: Capability changes take effect on the user's next action without re-login, 100% of the time.
- **SC-005**: An admin can grant or revoke a single capability in at most 3 interactions.
- **SC-006**: The last admin can never be demoted or deleted.
- **SC-007**: A user never sees or receives another user's capability data.

## Assumptions

- The capability set for v1 is the fixed list `users:list`, `users:create`, `users:update`, `users:delete` (extensible later); capabilities are independent of `role`, and admin implicitly holds all.
- Capabilities are mirrored into the session like `role` in feature 002, and real-time delivery reuses the existing change event (extended to carry capabilities).
- "Session data" in the admin card means role, current capabilities, and whether the user has an active session.
- Creating a user requires an initial password set by the admin; self-service registration remains out of scope.
- Capabilities currently scope only the `users` resource; the model generalizes, but other resources are out of scope for v1.
- Deleting a user invalidates that user's sessions (they are signed out on their next interaction / live).
