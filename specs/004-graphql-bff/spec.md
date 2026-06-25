# Feature Specification: GraphQL BFF — Single Entry Point

**Feature Branch**: `004-graphql-bff`

**Created**: 2026-06-22

**Status**: Draft

**Input**: User description: "The browser must talk only to the GraphQL layer, never directly to any backend API. Move login/logout into GraphQL mutations; the gateway sets/clears the httpOnly session cookie. The auth REST service is no longer reachable from the browser. The client uses GraphQL exclusively. Preserve all existing behavior."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in and out entirely through the GraphQL layer (Priority: P1)

A person signs in and out of the app, and every request the app makes — including authentication — goes to a single GraphQL endpoint. Signing in establishes the same authenticated session as before; signing out ends it.

**Why this priority**: Authentication is the only thing still bypassing the single entry point. Routing it through GraphQL is the core of the feature; without it the "single entry point" promise is false.

**Independent Test**: Sign in via the GraphQL endpoint, confirm the dashboard loads with a valid session; sign out via the GraphQL endpoint, confirm the session is gone — all while the app makes no request to any other backend.

**Acceptance Scenarios**:

1. **Given** valid credentials, **When** the person signs in through the GraphQL endpoint, **Then** an authenticated session is established (same cookie semantics as before) and the dashboard loads.
2. **Given** invalid credentials, **When** they attempt sign-in through the GraphQL endpoint, **Then** it is rejected with a generic failure that does not reveal which field was wrong.
3. **Given** a signed-in person, **When** they sign out through the GraphQL endpoint, **Then** the session ends and the cookie is cleared.
4. **Given** a signed-out person, **When** sign-out is requested, **Then** it succeeds as a no-op.

---

### User Story 2 - Backend services not reachable from the browser (Priority: P1)

The credential/session backend is no longer exposed to clients. Only the single GraphQL endpoint is publicly reachable; everything else lives behind it.

**Why this priority**: The security/operations reason for a BFF — shrink the public surface to one endpoint. Equal priority to US1 because "single entry point" requires both routing auth through GraphQL AND removing the other public door.

**Independent Test**: From outside the system, a direct request to the former auth endpoint is refused/unreachable, while the GraphQL endpoint serves all operations.

**Acceptance Scenarios**:

1. **Given** the deployed system, **When** a client tries to reach the auth service directly, **Then** the request fails (the service is not publicly exposed).
2. **Given** the deployed system, **When** a client uses the GraphQL endpoint, **Then** all operations (auth, data, realtime) work.

---

### User Story 3 - Single-origin client (Priority: P3)

The app is configured with one backend origin for everything, so cross-origin and credential handling involve only that single origin.

**Why this priority**: Simplification and fewer misconfiguration risks; valuable but follows naturally once US1/US2 are done.

**Independent Test**: Inspect the client configuration and network calls — exactly one backend origin appears, used for all operations.

**Acceptance Scenarios**:

1. **Given** the client, **When** it makes any backend call, **Then** the call targets the single GraphQL origin.
2. **Given** the client configuration, **When** reviewed, **Then** no second public backend origin is referenced.

---

### Edge Cases

- **Wrong password / unknown email** via GraphQL → generic rejection, identical for both.
- **Sign-out while not signed in** → succeeds as a no-op.
- **Old auth endpoint** → not publicly reachable; the app must not depend on it.
- **A stale client pointed at the old auth URL** → that call fails; the app's flows must not require it.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to sign in by submitting credentials to the GraphQL layer; on success the same authenticated session as today is established (opaque session id in the httpOnly cookie).
- **FR-002**: Users MUST be able to sign out through the GraphQL layer, ending the session and clearing the cookie.
- **FR-003**: Invalid sign-in via the GraphQL layer MUST be rejected with a generic failure that does not disclose which field was wrong.
- **FR-004**: The client MUST perform ALL operations — sign-in, sign-out, queries, mutations, realtime — through the single GraphQL endpoint, and MUST NOT call any other backend service directly.
- **FR-005**: The credential/session backend MUST NOT be reachable from the browser; only the GraphQL endpoint is exposed to clients.
- **FR-006**: Sign-in via the GraphQL layer MUST preserve credential-verification strength identical to today (hashed-password check; no plaintext).
- **FR-007**: The established session MUST carry the same data and behavior as before (role, capabilities, expiry, server-side enforcement, realtime updates) — no regression.
- **FR-008**: Cross-origin/credential configuration MUST involve only the single GraphQL origin.
- **FR-009**: All previously working flows (dashboard, user management, capability/role changes, last-admin guard, realtime) MUST continue to work unchanged.

### Key Entities *(include if feature involves data)*

- **Session** (existing): unchanged — opaque id in an httpOnly cookie, backed by the cache, carrying role + capabilities. Only the entry path that creates/clears it changes (now the GraphQL layer).
- **User Account** (existing): unchanged source of credentials and authorization data.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of client→backend calls (including sign-in and sign-out) target the single GraphQL endpoint; zero direct calls to any other backend.
- **SC-002**: A direct external request to the credential/session service is refused/unreachable.
- **SC-003**: Sign-in and sign-out via the GraphQL layer produce the same outcome as before (session established / cleared).
- **SC-004**: All prior user journeys pass with no regression (login → dashboard, permission changes, realtime, last-admin guard).
- **SC-005**: Exactly one backend origin appears in the client's cross-origin/credential configuration.

## Assumptions

- The existing GraphQL gateway becomes the sole browser-facing backend; sign-in and sign-out become GraphQL operations on it.
- The credential/session service becomes internal-only (its public port removed) or its sign-in logic is absorbed by the GraphQL layer — the implementation choice is deferred to planning; from the browser's perspective it is no longer reachable.
- The session mechanism (opaque id, httpOnly cookie, cache storage, reverse index, realtime) is reused unchanged; only the entry path changes.
- The authentication method is unchanged (email + password); this is a routing/exposure change, not a new auth scheme.
- Demo accounts, seeding, and migrations are unchanged.
