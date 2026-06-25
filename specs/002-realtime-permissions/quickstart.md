# Quickstart: Real-Time Permissions Panel

Validates feature 002 end-to-end. Run from `auth-session-system/` with the stack built per [plan.md](./plan.md) and seeded.

## Prerequisites

```bash
docker compose up --build -d
docker compose run --rm redis-auth-service npm run seed
```

Accounts: `admin@example.com / admin123` (admin), `user@example.com / user123` (user).

## Manual UI flow (the headline scenario)

1. Browser A: log in as **user@example.com**, stay on `/dashboard` (shows role `user`).
2. Browser B (or incognito): log in as **admin@example.com**, open `/admin`.
3. In `/admin`, change **user@example.com** → `admin`.
4. **Expected**: Browser A's dashboard updates the role to `admin` within ~2s **with no refresh** (SC-001), and an "Admin" link appears. Browser B's panel list also updates live.
5. Change them back to `user` → Browser A reflects it live.

## API validation (curl + cookies)

```bash
# admin cookie
curl -s -c /tmp/admin.txt -X POST http://localhost:4000/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}' >/dev/null
# user cookie
curl -s -c /tmp/user.txt -X POST http://localhost:4000/login -H 'Content-Type: application/json' \
  -d '{"email":"user@example.com","password":"user123"}' >/dev/null

gql() { curl -s -b "$1" -X POST http://localhost:4001/graphql -H 'Content-Type: application/json' -d "$2"; }
```

### FR-001/009 — admin-only
```bash
# non-admin users query -> FORBIDDEN
gql /tmp/user.txt '{"query":"{ users { id email role } }"}'
# admin users query -> list
gql /tmp/admin.txt '{"query":"{ users { id email role } }"}'
```

### FR-003/004 — change role (promote user -> admin)
```bash
UID=$(gql /tmp/admin.txt '{"query":"{ users { id email } }"}' | python3 -c 'import sys,json;print([u["id"] for u in json.load(sys.stdin)["data"]["users"] if u["email"]=="user@example.com"][0])')
gql /tmp/admin.txt "{\"query\":\"mutation{ setUserRole(userId:\\\"$UID\\\", role:\\\"admin\\\"){ id role } }\"}"
```

### FR-005 — effective without re-login (same user cookie, no new login)
```bash
# user's existing session now reports role admin
gql /tmp/user.txt '{"query":"{ me { email role } }"}'   # expect role: admin
```

### FR-008 — last-admin guard
```bash
# demote the original admin while it may be the last admin -> LAST_ADMIN error (no change)
AID=$(gql /tmp/admin.txt '{"query":"{ users { id email } }"}' | python3 -c 'import sys,json;print([u["id"] for u in json.load(sys.stdin)["data"]["users"] if u["email"]=="admin@example.com"][0])')
gql /tmp/admin.txt "{\"query\":\"mutation{ setUserRole(userId:\\\"$AID\\\", role:\\\"user\\\"){ id role } }\"}"
```

### FR-006/SC-001 — live push over SSE
```bash
# subscribe as the user (SSE), then in another shell run a setUserRole mutation; expect an event line within ~2s
curl -N -b /tmp/user.txt -H 'Accept: text/event-stream' -X POST http://localhost:4001/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"subscription{ permissionChanged { userId role } }"}'
```

### FR-003 — durability
```bash
docker compose restart postgres redis-auth-service graphql-gateway
# after restart, the promoted role persists
gql /tmp/admin.txt '{"query":"{ users { email role } }"}'
```

## Pass criteria

| Check | Expected |
|-------|----------|
| non-admin `users`/`setUserRole` | FORBIDDEN |
| admin promote/demote | returns new role, DB updated |
| user's live session after change | new role via `me`, no re-login |
| last admin demotion | LAST_ADMIN, unchanged |
| SSE subscription | event within ~2s of mutation |
| UI (browser A) | role updates with no refresh |
| restart | role persists |

See [contracts/graphql-permissions.md](./contracts/graphql-permissions.md) and [data-model.md](./data-model.md).
