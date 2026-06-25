# Phase 1 Data Model: Granular Permissions

## Entity: User Account (extended)

Adds `permissions` to the `users` table from feature 001.

| Field           | Type           | Notes |
|-----------------|----------------|-------|
| `id`            | uuid           | PK (existing) |
| `email`         | citext UNIQUE  | existing |
| `password_hash` | text           | existing |
| `name`          | text           | existing |
| `role`          | text           | existing (`admin`/`user`); admin ⇒ all capabilities |
| `permissions`   | `text[]`       | **NEW** — granted capability strings; default `'{}'` |
| `created_at`    | timestamptz    | existing |

### Migration — `migrations/002_permissions.sql`

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}';
```

Runs only on a fresh `pgdata` volume (initdb) OR must be applied to an existing DB (see quickstart note). Idempotent via `IF NOT EXISTS`.

### Capability vocabulary (v1, fixed)

`users:list`, `users:create`, `users:update`, `users:delete`. Validation: a capability string must be one of these (others rejected on `setUserPermissions`).

## Redis session value (extended) — `session:<sid>`

```json
{ "userId", "email", "name", "role", "permissions": ["users:list", ...], "createdAt" }
```

`permissions` added by `createSession`. Live edits patch `role` / `permissions` / `name` in place (KEEPTTL). Reverse index `user_sessions:<userId>` (from 002) is reused for both patching and delete-invalidation.

## Event payload: Permission Change Event (extended)

| Field        | Type      | Notes |
|--------------|-----------|-------|
| `userId`     | ID        | affected user |
| `email`      | String    | display |
| `role`       | String    | new role |
| `permissions`| [String!] | **NEW** — new capability set |
| `deleted`    | Boolean   | **NEW** — true when the user was deleted (client logs out) |
| `changedBy`  | ID        | acting admin/user |
| `at`         | String    | ISO timestamp |

## Effective-capability rule

`hasCapability(session, cap) = session.role === 'admin' || (session.permissions || []).includes(cap)`

## State / lifecycle

- Capabilities: granted/revoked by admin (`setUserPermissions`) → patched into live sessions → event.
- Role: `setUserRole` (admin) → patched → event; last-admin guard on demote.
- User record: `createUser` (cap `users:create`) inserts; `updateUser` (cap `users:update`) edits name; `deleteUser` (cap `users:delete`) removes + invalidates sessions; last-admin guard on delete.
