# Feature Specification: Real-Time Permissions Panel

**Feature Branch**: `002-realtime-permissions`

**Created**: 2026-06-21

**Status**: Draft

**Input**: User description: "Create a small panel to update a user's permissions in real time — changes reflect in the session cache and on the frontend instantly, via GraphQL. Build on the existing auth-session-system. Only admins may change permissions."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Admin changes a user's permissions and it takes effect immediately (Priority: P1)

An admin opens a small permissions panel, sees the list of users with their current access level, and changes one user's level. The change is saved durably and applied to that user's active session right away, so the user's effective permissions change without them signing out and back in.

**Why this priority**: This is the core capability — without persistent, immediately-effective permission changes, the feature delivers nothing. It is independently valuable even before any live-push polish.

**Independent Test**: As an admin, change a user's level in the panel; confirm the new level is stored and that the user's next authorized action reflects it without re-login.

**Acceptance Scenarios**:

1. **Given** an admin viewing the panel, **When** they change a user's access level to a valid value, **Then** the change is persisted and confirmed in the panel.
2. **Given** a user with an active session, **When** an admin changes that user's level, **Then** the user's effective permissions change on their next authorized action without requiring re-login.
3. **Given** a non-admin, **When** they attempt to open the panel or change any permission, **Then** the action is denied.

---

### User Story 2 - Affected user's screen updates in real time (Priority: P2)

While a user is looking at their dashboard, an admin changes that user's access level. The user's screen updates on its own — within a couple of seconds, no manual refresh — to reflect the new level.

**Why this priority**: The "real-time" promise to the end user. Builds on US1 (the change must first persist and apply) but adds the instant client-side reflection that makes the feature feel live.

**Independent Test**: Open a user's dashboard in one place; as an admin elsewhere, change that user's level; observe the dashboard update without a reload.

**Acceptance Scenarios**:

1. **Given** a user with their dashboard open, **When** an admin changes their level, **Then** the dashboard reflects the new level within ~2 seconds without a refresh.
2. **Given** a user whose live connection dropped and reconnected, **When** they reconnect, **Then** they see the current level (no stale value), even if the change happened while disconnected.

---

### User Story 3 - The panel itself stays live (Priority: P3)

An admin (or a second admin) watching the panel sees the user list update as changes happen, without reloading the page.

**Why this priority**: Quality-of-life for operators managing permissions; useful but the feature is usable without it (the editing admin already sees their own change confirmed in US1).

**Independent Test**: Open the panel in two places; make a change in one; confirm the other updates live.

**Acceptance Scenarios**:

1. **Given** two admins viewing the panel, **When** one changes a user's level, **Then** the other's panel reflects it live without refresh.

---

### Edge Cases

- **Last admin protection**: An attempt that would leave the system with zero admins is rejected, so administration can never be locked out.
- **Affected user offline**: If the user has no active session, the change still persists and applies at their next sign-in.
- **Live connection drop**: On reconnect, the client reflects the current stored level; missed in-flight events while disconnected do not leave a stale screen.
- **Invalid level**: A change to an unrecognized access level is rejected.
- **Concurrent edits**: Two admins changing the same user resolve to a single final value, and both panels converge on it.
- **Privacy of the live channel**: A regular user only receives updates about their own permissions, never other users'.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Only an admin MAY view the permissions panel and change permissions; the restriction MUST be enforced server-side, not merely hidden in the UI.
- **FR-002**: The panel MUST list all user accounts with their current access level.
- **FR-003**: An admin MUST be able to change any user's access level to a valid value.
- **FR-004**: A permission change MUST persist durably (survive a service restart).
- **FR-005**: A permission change MUST update the affected user's active session so their effective permissions change without requiring re-login.
- **FR-006**: A permission change MUST reach the affected user's open frontend within ~2 seconds with no manual refresh.
- **FR-007**: A permission change MUST reach any admin currently viewing the panel live, with no manual refresh.
- **FR-008**: The system MUST reject any change that would leave zero admins.
- **FR-009**: Permission-change and panel-data requests from unauthenticated or non-admin callers MUST be rejected.
- **FR-010**: If the affected user has no active session, the change MUST still persist and apply at their next sign-in.
- **FR-011**: The live update channel MUST deliver a regular user only their own permission updates; it MUST NOT expose other users' data to them.
- **FR-012**: After a live connection reconnects, the client MUST be able to obtain the current access level so it is never left displaying a stale value.

### Key Entities *(include if feature involves data)*

- **User Account** (existing): gains the role of the editable subject; key attribute for this feature is its **access level** (the permission being changed).
- **Permission Change Event**: the real-time notification emitted when an access level changes. Carries which user changed, the new access level, and when — enough for clients to update without re-fetching everything.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After an admin changes a user's access level, the affected user's open screen reflects it within 2 seconds without a refresh in at least 95% of cases.
- **SC-002**: A changed access level takes effect on the user's next authorized action without re-login, 100% of the time.
- **SC-003**: Permission changes persist across a full service restart, 100% of the time.
- **SC-004**: 100% of permission-change attempts by non-admins are rejected.
- **SC-005**: The system never reaches a state with zero admins through the panel.
- **SC-006**: An admin can change a user's access level in at most 3 interactions (open panel → select user → set level).

## Assumptions

- **"Permissions" = the user's access level (role)**, extending the existing `admin`/`user` role rather than introducing a separate granular per-action permission system. Granular permissions are out of scope for this version (can be a follow-up).
- Real-time delivery uses the existing GraphQL gateway's live-update (subscription) capability; the affected user and admins receive pushed updates over a live connection.
- The acting admin's identity and authorization come from the existing session (role = admin).
- An audit trail of who changed whom is out of scope for this version (future enhancement).
- The set of valid access levels is the existing fixed set (`admin`, `user`).
- Reconnect recovery is "fetch current state on reconnect"; guaranteed replay of every missed event while disconnected is out of scope.
