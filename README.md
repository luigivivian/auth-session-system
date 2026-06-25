# auth-session-system

Login + Redis-backed sessions + granular permissions, consumed by a realtime dashboard through a single GraphQL BFF. One `docker compose up`.

## Architecture

The browser talks to **one** backend — the GraphQL gateway (BFF). It enforces authz, serves all **reads**, and owns realtime + cookies, but it is **read-only** on the data stores: every **write** is delegated to an internal auth service that no one else can reach.

```mermaid
flowchart TB
  B["Browser — front-auth<br/>Next.js 15 + Tailwind v4 · :3000"]
  G["GraphQL Gateway (BFF) · :4001<br/>TypeScript · module-per-domain<br/>PUBLIC · authz · reads · CSRF · cookies · SSE"]
  A["redis-auth-service · :4000<br/>TypeScript + Prisma · layered<br/>INTERNAL write API · no public port"]
  R[("Redis :6379<br/>session:* · user_sessions:* · user_gen:*<br/>rate-limit · pub/sub · ACL users (no default)")]
  P[("Postgres :5432<br/>users (bcrypt) · least-privilege roles")]

  B -->|"GraphQL · httpOnly sid cookie<br/>+ x-graphql-yoga-csrf"| G
  G ==>|"ALL WRITES · x-internal-token<br/>(internal network only)"| A
  G -->|"READ · ACL 'gateway'<br/>GETEX TTL-slide · NOPERM on writes"| R
  G -->|"READ · role gateway_ro<br/>re-read authz on stale gen · no password_hash"| P
  A ==>|"WRITE · ACL 'auth'<br/>sessions · user_gen counter"| R
  A ==>|"WRITE · role auth_rw · DML<br/>users · last-admin advisory lock"| P
  G <-.->|"permissionChanged · pub/sub"| R
  G -.->|"SSE realtime push"| B

  classDef cli fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  classDef pub fill:#dcfce7,stroke:#16a34a,color:#14532d
  classDef int fill:#ffedd5,stroke:#ea580c,color:#7c2d12
  classDef store fill:#f1f5f9,stroke:#475569,color:#0f172a
  class B cli
  class G pub
  class A int
  class R,P store
```

> Thin arrows = gateway **reads** (least-privilege: `gateway` ACL user + `gateway_ro` role, no hashes); thick = **writes** delegated to the internal auth service; dashed = realtime (pub/sub → SSE).

- **graphql-gateway (BFF)** — the only browser-facing backend. Runs `login`/`logout` + user CRUD + `setUserRole`/`setUserPermissions` mutations, `me`/`dashboard`/`users` queries, and the `permissionChanged` subscription (SSE). Validates the cookie against Redis and enforces role/capabilities **server-side** — then delegates the actual write. Connects to Postgres as a read-only role (`gateway_ro`) that cannot read `password_hash`.
- **redis-auth-service** — internal-only (no published port), **TypeScript + Prisma**, layered `routes → controllers → services → Prisma`. Token-guarded `/internal/*` endpoints are the **sole writer** of Redis sessions and the `users` table (Postgres role `auth_rw`, DML only). Also holds DB migrations + seed. Reachable only by the gateway, which must present `x-internal-token`.
- **front-auth** — Next.js. Uses a single GraphQL origin for everything (`credentials: "include"`).

## Key benefits

| Benefit | Why it matters |
|---|---|
| **Least-privilege by default** | The public gateway is read-only on Redis + Postgres — it cannot write data or read password hashes. Enforced at the database (`42501`) and Redis ACL (`NOPERM`), not by convention. |
| **Minimal attack surface** | One public origin; the internal write API and both data stores expose no host ports. A compromised gateway still cannot mutate data or leak hashes. |
| **Single source of authorization** | Role and capability checks live in one service — no auth-logic drift across the stack. |
| **Independent scalability** | The stateless read gateway scales horizontally (Redis pub/sub fans out across replicas); the write service stays lean. |
| **Resilient under partial failure** | If the write service is down, reads and sessions keep serving — degraded, not offline. |
| **Zero re-login on permission changes** | Version-based invalidation (`user_gen` counter) applies role/permission updates live, with no per-session rewrite. |
| **Instant session revocation** | Opaque server-side sessions in Redis — delete the key to revoke; one TTL source of truth (no JWT expiry lag). |
| **Typed, modular, maintainable** | TypeScript end-to-end; GraphQL organized per domain module; a stable internal HTTP contract lets each service be rewritten independently. |
| **One-command setup** | The full stack runs with a single `docker compose up`. |

## Why this shape

- **Single BFF entry** — the browser reaches only the GraphQL origin; the auth service and stores aren't publicly exposed, and CORS/credentials involve one origin.
- **Reads and writes are physically separated** — the gateway delegates every write to the internal auth service and connects to Postgres with a SELECT-only role that can't even read `password_hash`. A bug in the public gateway cannot mutate data or leak hashes; the split is enforced at the database (`42501` on any write), not by convention.
- **Defense in depth on the internal hop** — the auth service has no public port and rejects any call lacking the shared `INTERNAL_TOKEN`; both services refuse to boot without it. Authz still lives in one place (the gateway) to avoid capability-logic drift.
- **Brute-force throttle** — failed logins are rate-limited per email + per IP (sliding window in Redis, reset on success); over the cap the `login` mutation returns `TOO_MANY_REQUESTS`.
- **CSRF prevention** — the gateway requires a custom `x-graphql-yoga-csrf` header, forcing a CORS preflight that a cross-site forgery can't satisfy (on top of `SameSite=Lax` + JSON content-type). The web client and the SSE client both send it.
- **Version-based session invalidation** — a role/permission change bumps a persistent `user_gen:<userId>` counter instead of rewriting every live session; the gateway re-reads authz from Postgres only when a session's generation is behind. Changes take effect with no re-login; unchanged sessions stay on the fast Redis-only path.
- **Locked-down stores** — neither Redis nor Postgres publishes a host port; passwords use bcrypt cost 12. Redis runs with ACL users (`redis/users.acl`): the gateway user is **read-only** on session keys + pub/sub (`SET`/`DEL`/`INCR` return NOPERM), the auth user is the only writer — so the read/write split is enforced at Redis too, not just Postgres.
- **Opaque session over JWT** — server-side state in Redis means instant revocation and one TTL source of truth.
- **httpOnly cookie** — unreadable by JS (XSS-safe); set by the gateway via a Yoga `onResponse` plugin.
- **Capabilities mirrored into the session** — changes take effect with no re-login and push live over SSE.

## Run

```
docker compose up --build
```

Then open http://localhost:3000.

| Service            | URL                              |
|--------------------|----------------------------------|
| Frontend dashboard | http://localhost:3000            |
| GraphQL gateway (BFF) | http://localhost:4001/graphql |
| redis-auth-service | internal only (no published port) |
| Redis              | internal only (password-protected) |
| Postgres           | internal only                    |

> The browser talks **only** to the GraphQL gateway — login, data, and realtime all go through it. The auth service, Redis, and Postgres are internal (no published ports); reach the stores with `docker compose exec` when needed.

## Demo credentials

```
admin@example.com / admin123
user@example.com  / user123
```

## Try it without the UI

```bash
# Login via GraphQL, capturing the session cookie
curl -i -c cookies.txt -X POST http://localhost:4001/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"mutation{ login(email:\"admin@example.com\",password:\"admin123\"){ id email role } }"}'

# Query with that cookie (same single endpoint)
curl -b cookies.txt -X POST http://localhost:4001/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ me { name role permissions } dashboard { welcome stats { label value } } }"}'

# Log out
curl -b cookies.txt -X POST http://localhost:4001/graphql \
  -H 'Content-Type: application/json' -d '{"query":"mutation{ logout }"}'
```

## Admin panel & real-time permissions

Users are stored in Postgres (`users` table, seeded by `npm run seed`). Admins can change a user's role from a live panel:

- Log in as `admin@example.com` → an **Admin** link appears on `/dashboard` → opens **`/admin`**.
- The panel lists users with a role dropdown. Changing a role:
  1. persists to Postgres,
  2. bumps that user's **generation counter** so their live sessions re-read authz on the next request (takes effect with no re-login),
  3. pushes a `permissionChanged` event over a **GraphQL subscription (SSE)**.
- The affected user's dashboard and any open admin panel update **instantly, no refresh**.

Authorization is server-side: `setUserRole`/`setUserPermissions` are admin-only; a regular user's subscription only receives their own changes; the last admin cannot be demoted or deleted.

GraphQL surface (gateway): `query users`, `mutation setUserRole(userId, role)`, `subscription permissionChanged`. See `specs/002-realtime-permissions/`.

## Granular permissions & dynamic user management

Beyond the admin/user role, each user has a **capability set** (`users.permissions text[]`): `users:list`, `users:create`, `users:update`, `users:delete`. Admins implicitly hold all.

- A **user-management card** renders below the dashboard; each section appears only if the current user holds the matching capability (admins see everything). It re-renders **live** when capabilities change, and a deleted user is logged out instantly.
- Every resource validates its capability **server-side**: `users`→`users:list`, `createUser`→`users:create`, `updateUser`→`users:update`, `deleteUser`→`users:delete`. Hiding the UI is never the only control.
- **No self-escalation**: only admins (`setUserPermissions`/`setUserRole`) grant capabilities/roles; a non-admin with `users:create`/`users:update` cannot set role or permissions, and nobody can delete their own account or the last admin.

A capability change bumps the user's generation counter, so the gateway re-reads it from Postgres on the next request — it takes effect with no re-login. Apply the migration on an existing DB:

```bash
docker compose exec -T postgres psql -U auth -d auth -c \
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}';"
```

GraphQL surface added: `createUser`, `updateUser`, `deleteUser`, `setUserPermissions`. See `specs/003-granular-permissions/`.

## Local dev (without Docker)

Each service runs standalone with a local Redis (`redis-server`) and `.env` copied from `.env.example`:

```
# redis-auth-service is TypeScript + Prisma — generate the client first
cd redis-auth-service && npm install && npx prisma generate && npm run dev   # tsx watch
cd graphql-gateway    && npm install && npm run dev
cd front-auth         && npm install && npm run dev
```

## Production notes

- Users are DB-backed (Postgres); point `DATABASE_URL` at a managed Postgres (e.g. Supabase) and enable the `citext` extension there. The gateway should use the read-only `gateway_ro` role and the auth service the `auth_rw` role (`migrations/003_roles.sql`, applied on a fresh volume).
- Set a real `INTERNAL_TOKEN` and `REDIS_PASSWORD` (compose reads `${INTERNAL_TOKEN}`/`${REDIS_PASSWORD}`); both services refuse to start without the token. The auth service, Redis, and Postgres must stay off the public network.
- Tune the login throttle via `LOGIN_RL_WINDOW` / `LOGIN_RL_EMAIL_MAX` / `LOGIN_RL_IP_MAX` (defaults: 5 per email + 30 per IP / 900s).
- Set `NODE_ENV=production` so the cookie is marked `secure` (requires HTTPS).
- Behind one domain, set the cookie `domain` and tighten `sameSite`/CORS instead of relying on localhost same-site behavior.
- For multi-instance gateways, subscription fan-out already goes through Redis pub/sub; the last-admin guard is single-statement (see DEVLOG "Watch Out" for the concurrency residual).
