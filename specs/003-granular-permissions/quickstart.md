# Quickstart: Granular Permissions & Dynamic User Management

Validates feature 003. Run from `auth-session-system/`.

## Prerequisites

The `permissions` column is added by `migrations/002_permissions.sql`. initdb only runs migrations on a **fresh** volume, so on an existing stack apply it once:

```bash
docker compose up --build -d
# apply the new migration to the existing DB (no-op if already applied):
docker compose exec -T postgres psql -U auth -d auth -f /docker-entrypoint-initdb.d/002_permissions.sql || \
  docker compose exec -T postgres psql -U auth -d auth -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}';"
docker compose run --rm redis-auth-service npm run seed
```

(Or start clean: `docker compose down -v && docker compose up --build -d && docker compose run --rm redis-auth-service npm run seed`.)

Accounts: `admin@example.com/admin123` (admin), `user@example.com/user123` (user, no capabilities).

## API validation

```bash
GQL=http://localhost:4001/graphql; AUTH=http://localhost:4000
login(){ curl -s -c "$2" -X POST $AUTH/login -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$3\"}" >/dev/null; }
gql(){ curl -s -b "$1" -X POST $GQL -H 'Content-Type: application/json' -d "$2"; }
login admin@example.com /tmp/admin.txt admin123
login user@example.com  /tmp/user.txt  user123
```

### SC-002 / FR-004 — server-side enforcement
```bash
# user has no capabilities -> users list FORBIDDEN
gql /tmp/user.txt '{"query":"{ users { id } }"}'
# admin grants users:list to the user
UID=$(gql /tmp/admin.txt '{"query":"{ users { id email } }"}' | python3 -c 'import sys,json;print([u["id"] for u in json.load(sys.stdin)["data"]["users"] if u["email"]=="user@example.com"][0])')
gql /tmp/admin.txt "{\"query\":\"mutation{ setUserPermissions(userId:\\\"$UID\\\",permissions:[\\\"users:list\\\"]){ id permissions } }\"}"
# FR-003: same user session now lists WITHOUT re-login, but create is still FORBIDDEN
gql /tmp/user.txt '{"query":"{ users { email role } }"}'
gql /tmp/user.txt '{"query":"mutation{ createUser(email:\"x@x.com\",name:\"X\",password:\"p\"){id} }"}'   # FORBIDDEN
```

### capability-based create (non-admin)
```bash
gql /tmp/admin.txt "{\"query\":\"mutation{ setUserPermissions(userId:\\\"$UID\\\",permissions:[\\\"users:list\\\",\\\"users:create\\\"]){ permissions } }\"}"
gql /tmp/user.txt '{"query":"mutation{ createUser(email:\"new@example.com\",name:\"New\",password:\"new123\"){ id email role permissions } }"}'  # ok, role=user, perms=[]
login new@example.com /tmp/new.txt new123   # SC-003 new user can sign in
gql /tmp/new.txt '{"query":"{ me { email role permissions } }"}'
```

### escalation guard
```bash
# non-admin create cannot set elevated role/permissions
gql /tmp/user.txt '{"query":"mutation{ createUser(email:\"evil@x.com\",name:\"E\",password:\"p\",role:\"admin\",permissions:[\"users:delete\"]){ role permissions } }"}'  # role=user, perms=[]
# non-admin cannot grant capabilities
gql /tmp/user.txt "{\"query\":\"mutation{ setUserPermissions(userId:\\\"$UID\\\",permissions:[\\\"users:delete\\\"]){id} }\"}"  # FORBIDDEN
```

### last-admin + delete invalidation
```bash
AID=$(gql /tmp/admin.txt '{"query":"{ users { id email role } }"}' | python3 -c 'import sys,json;print([u["id"] for u in json.load(sys.stdin)["data"]["users"] if u["email"]=="admin@example.com"][0])')
gql /tmp/admin.txt "{\"query\":\"mutation{ deleteUser(userId:\\\"$AID\\\") }\"}"   # LAST_ADMIN
NID=$(gql /tmp/admin.txt '{"query":"{ users { id email } }"}' | python3 -c 'import sys,json;print([u["id"] for u in json.load(sys.stdin)["data"]["users"] if u["email"]=="new@example.com"][0])')
gql /tmp/admin.txt "{\"query\":\"mutation{ deleteUser(userId:\\\"$NID\\\") }\"}"   # true
gql /tmp/new.txt '{"query":"{ me { email } }"}'   # me: null (session invalidated)
```

### live (SSE) — capability appears within 2s
```bash
curl -sN -b /tmp/user.txt -H 'Accept: text/event-stream' -H 'Content-Type: application/json' -X POST $GQL \
  -d '{"query":"subscription{ permissionChanged { userId permissions deleted } }"}' &
SSE=$!; sleep 2
gql /tmp/admin.txt "{\"query\":\"mutation{ setUserPermissions(userId:\\\"$UID\\\",permissions:[\\\"users:list\\\",\\\"users:update\\\"]){ permissions } }\"}"
sleep 2; kill $SSE   # expect an event with the new permissions
```

## UI flow

Sign in as admin → below the dashboard, a **user-management card** lists users with role/capabilities/session status, with per-user capability checkboxes + role. Grant `users:create` to the user in another browser → their dashboard grows a create-user form within ~2s, no refresh. Revoke `users:list` → their list disappears live. Delete a logged-in user → that browser returns to the login screen.

## Pass criteria

| Check | Expected |
|-------|----------|
| no-capability user CRUD | FORBIDDEN |
| granted capability | resource works, others still FORBIDDEN |
| capability change | effective via `me` without re-login |
| non-admin create | role/perms forced to defaults; cannot self-escalate |
| setUserPermissions/Role by non-admin | FORBIDDEN |
| created user | can sign in |
| delete last admin | LAST_ADMIN |
| delete online user | session invalidated (`me` null) |
| SSE | event with new permissions ≤2s |
