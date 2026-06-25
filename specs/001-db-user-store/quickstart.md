# Quickstart: Database-Backed User Store

Validates the feature end-to-end. Run from `auth-session-system/`. Assumes implementation per [plan.md](./plan.md) is complete.

## Prerequisites

- Docker + Docker Compose
- Ports free: 3000, 4000, 4001, 6379, 5432

## Setup

```bash
# 1. Build + start (now includes the postgres service)
docker compose up --build -d

# 2. Provision initial accounts into the empty DB (idempotent)
docker compose run --rm redis-auth-service npm run seed
```

Expected: seed prints the accounts it created (and skips any that already exist on a second run).

## Validation scenarios

### SC-002 / FR-002 / FR-003 — credential matrix

```bash
# valid → 200 + sid cookie, body has NO password_hash
curl -s -i -c /tmp/c.txt -X POST http://localhost:4000/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}' | head -n 15

# wrong password → 401 invalid credentials
curl -s -X POST http://localhost:4000/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"WRONG"}'

# unknown email → 401, byte-identical message
curl -s -X POST http://localhost:4000/login -H 'Content-Type: application/json' \
  -d '{"email":"nobody@example.com","password":"x"}'
```

### FR-010 — case/space normalization

```bash
# mixed case + trailing space → still 200
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:4000/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ADMIN@EXAMPLE.COM ","password":"admin123"}'
```

### SC-005 — no regression through the gateway

```bash
curl -s -b /tmp/c.txt -X POST http://localhost:4001/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ me { name role } dashboard { welcome } }"}'
# expect: Admin / admin + welcome message (unchanged)
```

### SC-001 — durability across restart

```bash
docker compose restart redis-auth-service postgres
# log in again with the same account → still 200 (no re-seed needed)
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:4000/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}'
```

### FR-011 — fail-safe on store outage

```bash
docker compose stop postgres
# login now returns 500, NOT a fallback success
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:4000/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}'   # expect 500
docker compose start postgres
```

### SC-004 / FR-007 — no plaintext, hash never exposed

```bash
# response body must not contain password or hash
curl -s -X POST http://localhost:4000/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123"}' | grep -i 'password\|hash' && echo "LEAK" || echo "clean"

# stored value is a bcrypt hash, not the plaintext
docker compose exec postgres psql -U auth -d auth -c \
  "select email, left(password_hash,7) as hash_prefix from users;"
# expect hash_prefix like '$2a$10$' or '$2b$10$', never 'admin123'
```

## Pass criteria

| Check | Expected |
|-------|----------|
| valid login | `200` + `sid` cookie, no hash in body |
| wrong pw / unknown email | `401`, identical `invalid credentials` |
| case+space email | `200` |
| gateway me/dashboard | unchanged data |
| restart then login | `200` (durable) |
| postgres down | `500` (no fallback) |
| stored credential | bcrypt hash, never plaintext |

See [contracts/auth-api.md](./contracts/auth-api.md) and [data-model.md](./data-model.md) for full details.
