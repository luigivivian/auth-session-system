# Feature Specification: Database-Backed User Store

**Feature Branch**: `001-db-user-store`

**Created**: 2026-06-21

**Status**: Draft

**Input**: User description: "Replace the in-memory demo user store in redis-auth-service with a real database-backed user store. Persist users (email, password hash, display name, role). The /login endpoint must look up the user by email and verify the password against the stored hash; on success the existing session flow is unchanged. No change to the GraphQL gateway or front-auth."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in against persisted accounts (Priority: P1)

A registered person signs in with their email and password and reaches the authenticated dashboard. Their account lives in a durable store, so it exists regardless of how many times the service has restarted or which instance handles the request.

**Why this priority**: This is the core reason the feature exists — authentication must be backed by real, durable accounts instead of a hardcoded list that vanishes on redeploy and cannot grow.

**Independent Test**: Seed one account, restart the service, sign in with that account's credentials, and confirm access to the dashboard. Delivers value on its own: a real, surviving login.

**Acceptance Scenarios**:

1. **Given** a persisted account with a known email and password, **When** the person submits those exact credentials, **Then** authentication succeeds and a signed-in session is established.
2. **Given** a persisted account, **When** the person submits the correct email but a wrong password, **Then** authentication is rejected and no session is created.
3. **Given** an email that matches no account, **When** the person submits it with any password, **Then** authentication is rejected and no session is created.
4. **Given** a successful sign-in, **When** the session is later validated by the consuming dashboard, **Then** it behaves exactly as before this feature (no client-visible change).

---

### User Story 2 - Provision the initial accounts (Priority: P2)

An operator brings an empty database to a known starting state by loading a defined set of initial accounts, so the system is usable immediately after deployment.

**Why this priority**: Without a repeatable way to populate accounts, a fresh database has zero users and nobody can sign in. Required for the feature to be operable, but secondary to the sign-in path itself.

**Independent Test**: Point the service at an empty database, run the provisioning step, and confirm the defined accounts can sign in.

**Acceptance Scenarios**:

1. **Given** an empty account store, **When** the operator runs the provisioning step, **Then** the defined initial accounts exist and can authenticate.
2. **Given** accounts already provisioned, **When** the provisioning step runs again, **Then** it does not create duplicates and does not corrupt existing accounts.

---

### Edge Cases

- **Store unreachable at sign-in**: authentication fails safely (the person is not signed in) and the system never falls back to a hardcoded account list.
- **Duplicate email**: the store rejects or de-duplicates so two accounts cannot share one email.
- **Account with missing/corrupted stored credential**: treated as invalid credentials, not as a successful or crashing login.
- **Email letter-case / surrounding spaces**: lookup is case-insensitive and trims surrounding whitespace, so `Admin@Example.com ` matches `admin@example.com`.
- **Empty email or password submitted**: rejected as a bad request before any store lookup.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST persist user accounts durably such that all accounts survive a full restart or redeploy of the authentication service.
- **FR-002**: System MUST authenticate a sign-in attempt by locating the account whose email matches the submitted email and verifying the submitted password against that account's stored credential.
- **FR-003**: System MUST reject a sign-in when no account matches the email OR the password does not verify, returning the same generic rejection in both cases (no disclosure of which condition failed).
- **FR-004**: Each account MUST record a unique identifier, a unique email, a one-way hashed password credential, a display name, and a role.
- **FR-005**: System MUST guarantee email uniqueness so that no two accounts share the same email.
- **FR-006**: On successful authentication, the system MUST reuse the existing session behavior unchanged — a server-side session is created, returned to the client, and keeps the person signed in until expiry or sign-out.
- **FR-007**: System MUST never persist or return a plaintext password; stored credentials MUST be one-way hashed and never exposed in any response.
- **FR-008**: System MUST provide a repeatable, idempotent way to provision an initial set of accounts into an empty store.
- **FR-009**: System MUST preserve the existing client-facing sign-in, sign-out, and current-user contract with no change visible to the dashboard or the session-validating gateway.
- **FR-010**: System MUST normalize email for matching (case-insensitive, trimmed) so equivalent emails resolve to the same account.
- **FR-011**: When the account store is unavailable, the system MUST fail the sign-in safely and MUST NOT authenticate against any hardcoded or in-memory fallback.

### Key Entities *(include if feature involves data)*

- **User Account**: A person who can sign in. Attributes: unique identifier, unique email (the login handle), one-way hashed password credential, display name (shown after sign-in), role (authorization level, e.g. admin vs regular). Replaces the previous hardcoded in-memory list.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of provisioned accounts can sign in after a full service restart, demonstrating durability beyond process memory.
- **SC-002**: Across a credential test matrix (valid email + valid password, valid email + wrong password, unknown email), authentication produces the correct accept/reject outcome 100% of the time.
- **SC-003**: A person experiences no noticeable change in sign-in speed — sign-in completes in under 1 second under normal conditions.
- **SC-004**: No plaintext password is ever stored or returned, verifiable by inspecting both the persisted data and every client response.
- **SC-005**: All previously working sign-in → dashboard journeys continue to pass with zero changes to the dashboard or the session-validating gateway (no regression).
- **SC-006**: Starting from an empty store, an operator reaches a fully usable system (at least one account able to sign in) using only the documented provisioning step.

## Assumptions

- Self-service registration, password reset, and account management UIs are out of scope for this feature; accounts are provisioned by an operator via the seeding/provisioning step.
- The existing session mechanism (server-side session keyed in the cache, returned as an httpOnly cookie, validated by the gateway) is reused unchanged.
- The existing one-way password hashing approach is reused for stored credentials.
- The two existing demo accounts are recreated as the default initial seed to preserve current behavior for testing.
- A single shared account store backs the authentication service; multi-tenant or per-customer data separation is out of scope.
- Email is treated as the canonical login identifier and is unique per account.
