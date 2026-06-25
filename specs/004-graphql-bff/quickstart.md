# Quickstart: GraphQL BFF — Single Entry Point

Validates feature 004. Run from `auth-session-system/`.

## Setup

```bash
docker compose up --build -d
# seed still runs via the (now internal) auth service image
docker compose run --rm redis-auth-service npm run seed
```

GraphQL is the only public endpoint: `http://localhost:4001/graphql`. The auth service no longer publishes `:4000`.

## API validation (everything via GraphQL)

```bash
GQL=http://localhost:4001/graphql
gql(){ curl -s "$@" -X POST $GQL -H 'Content-Type: application/json'; }

# 1. login via GraphQL -> User + Set-Cookie sid
gql -i -c /tmp/c.txt -d '{"query":"mutation{ login(email:\"admin@example.com\",password:\"admin123\"){ id email role permissions } }"}' | grep -iE 'set-cookie|"login"'

# 2. wrong password -> UNAUTHENTICATED, no cookie
gql -d '{"query":"mutation{ login(email:\"admin@example.com\",password:\"WRONG\"){ id } }"}'

# 3. unknown email -> identical UNAUTHENTICATED
gql -d '{"query":"mutation{ login(email:\"nobody@example.com\",password:\"x\"){ id } }"}'

# 4. me with the cookie -> session intact (role + permissions)
gql -b /tmp/c.txt -d '{"query":"{ me { email role permissions } }"}'

# 5. logout -> true + clears cookie; me afterwards -> null
gql -b /tmp/c.txt -c /tmp/c.txt -d '{"query":"mutation{ logout }"}'
gql -b /tmp/c.txt -d '{"query":"{ me { email } }"}'    # expect me: null
```

## Single-entry checks

```bash
# 6. auth service NOT publicly reachable (port unpublished) -> connection refused
curl -s -o /dev/null -w "auth :4000 -> %{http_code}\n" --max-time 3 http://localhost:4000/health || echo "auth :4000 -> refused (expected)"

# 7. front references only the GraphQL origin (no AUTH_URL)
grep -rn "NEXT_PUBLIC_AUTH_URL\|:4000" front-auth/lib front-auth/app 2>/dev/null && echo "FOUND direct-auth refs (should be none)" || echo "clean: GraphQL-only"
```

## No-regression (features 001–003 still work)

```bash
# users CRUD / permissions / realtime still function through the gateway
gql -b /tmp/c.txt -d '{"query":"{ users { email role permissions hasSession } }"}'   # admin cookie
```

## UI flow

Open http://localhost:3000 → login `admin@example.com / admin123` → dashboard + user-management card. Browser DevTools → Network: every request goes to `:4001` only; nothing to `:4000`. Toggle a capability → live update still works. Logout → returns to login.

## Pass criteria

| Check | Expected |
|-------|----------|
| login via GraphQL | User + `Set-Cookie: sid; HttpOnly` |
| wrong/unknown creds | identical `UNAUTHENTICATED`, no cookie |
| me after login | role + permissions |
| logout | true, cookie cleared, `me` null |
| `:4000` from host | refused (unpublished) |
| client refs | only `:4001`, no `AUTH_URL`/`:4000` |
| 001–003 flows | unchanged |
