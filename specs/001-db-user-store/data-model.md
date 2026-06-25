# Phase 1 Data Model: Database-Backed User Store

## Entity: User Account

The account of record for anyone who can sign in. Replaces the in-memory array in `redis-auth-service/src/users.js`.

| Field           | Type                     | Constraints                                  | Notes |
|-----------------|--------------------------|----------------------------------------------|-------|
| `id`            | `uuid`                   | PK, default `gen_random_uuid()`              | Stable internal identifier (was string "1"/"2") |
| `email`         | `citext`                 | UNIQUE, NOT NULL                             | Login handle; case-insensitive (FR-005, FR-010) |
| `password_hash` | `text`                   | NOT NULL                                     | bcrypt hash; never returned to clients (FR-007) |
| `name`          | `text`                   | NOT NULL                                     | Display name shown after sign-in |
| `role`          | `text`                   | NOT NULL, default `'user'`, CHECK in (`'admin'`,`'user'`) | Authorization level |
| `created_at`    | `timestamptz`            | NOT NULL, default `now()`                    | Audit |

### Validation rules (from requirements)

- `email` UNIQUE + `citext` → no two accounts share an email regardless of case (FR-005).
- `password_hash` NOT NULL and never selected into any client response (FR-007). Login selects it server-side only for verification.
- App normalizes `email` with `.trim().toLowerCase()` before insert/lookup (FR-010).
- `role` constrained to the known set; default `user`.

### Relationships

None. Single standalone table. Sessions live in Redis keyed by opaque id and reference only `userId` (= `users.id`) inside the cached JSON — no FK, by design (cache vs system-of-record separation).

### State transitions

None for this feature (no account lifecycle/status). Accounts are created by provisioning and read at login. Mutation (disable, password change) is out of scope (see spec Assumptions).

## DDL — `migrations/001_users.sql`

```sql
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  name          text NOT NULL,
  role          text NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
```

`gen_random_uuid()` is built in to Postgres 13+ (`pgcrypto` not required on 16). The UNIQUE constraint provides the lookup index on `email`.

## Initial seed (provisioned, not in DDL)

Recreates the two existing demo accounts for parity (spec Assumptions). Hashes computed in `scripts/seed.js`:

| email               | password (demo) | name          | role  |
|---------------------|-----------------|---------------|-------|
| admin@example.com   | admin123        | Admin         | admin |
| user@example.com    | user123         | Regular User  | user  |

Inserted via `INSERT ... ON CONFLICT (email) DO NOTHING` for idempotency (FR-008).
