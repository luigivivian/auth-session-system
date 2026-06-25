# Phase 0 Research: Real-Time Permissions Panel

## Decision 1 — Real-time transport: GraphQL Subscriptions over SSE (Yoga built-in)

- **Decision**: Use GraphQL Yoga's built-in subscription support, delivered over Server-Sent Events (SSE). No separate WebSocket server.
- **Rationale**: Yoga serves subscriptions over SSE on the same `/graphql` endpoint out of the box — no extra port, no `ws` handshake, works through the existing CORS+credentials setup so the httpOnly cookie authenticates the subscription. One-directional server→client is exactly what "push permission changes" needs.
- **Alternatives**: `graphql-ws` over WebSocket — rejected — needs a separate server + cookie-on-WS-upgrade handling, more moving parts for no benefit here. Polling — rejected — fails the "instant, no refresh" goal and wastes requests.

## Decision 2 — Event fanout: Redis pub/sub via `@graphql-yoga/redis-event-target`

- **Decision**: `createPubSub({ eventTarget: createRedisEventTarget({ publishClient, subscribeClient }) })` using ioredis. Publish `permissionChanged` on role change; subscriptions consume from it.
- **Rationale**: Satisfies "reflect in redis" literally and makes the system correct across multiple gateway instances (an in-memory PubSub only fans out within one process). Redis pub/sub is fire-and-forget, which matches the spec's "fetch current state on reconnect" recovery model (no guaranteed replay needed).
- **Alternatives**: In-memory `createPubSub()` — rejected — single-instance only; breaks if the gateway scales. Postgres LISTEN/NOTIFY — rejected — Redis is already present and is the stated cache layer.

## Decision 3 — Applying a role change to active sessions: `user_sessions:<userId>` reverse index

- **Decision**: auth-service maintains a Redis SET `user_sessions:<userId>` containing that user's active `sid`s — `SADD` on `createSession`, `SREM` on `destroySession`, with the set's TTL refreshed to `SESSION_TTL`. On a role change, the gateway reads the set, and for each `sid` whose `session:<sid>` still exists, rewrites the stored JSON's `role` (preserving remaining TTL via `KEEPTTL`).
- **Rationale**: Sessions are keyed by opaque `sid` with `userId` *inside* the value — there is no way to find a user's sessions without a reverse index. This is the minimal structure that makes "change takes effect without re-login" (FR-005) possible. Skipping `sid`s whose session already expired keeps it self-cleaning.
- **Alternatives**: Stop caching role in the session and read it from Postgres on every gateway request — rejected — changes the existing design and adds a DB hit per request; the spec explicitly wants the change reflected *in Redis*. Scan all `session:*` keys on each change — rejected — O(all sessions) and uses `KEYS`/`SCAN` hot path.

## Decision 4 — Where the mutation lives: the gateway (with its own `pg` pool)

- **Decision**: `setUserRole` mutation + `users` admin query live in the gateway. The gateway gets a `pg` pool to `UPDATE users SET role` and `SELECT` the list, writes the affected session JSON in the shared Redis, and publishes the event.
- **Rationale**: The gateway is the GraphQL surface and already has the validated admin session in context — single coherent flow, no service-to-service auth to invent. The DB write is parameterized and against the same Postgres.
- **Alternatives**: Gateway calls a new protected auth-service REST endpoint — rejected for v1 — requires forwarding/replicating admin authz across services for marginal separation benefit. Can be revisited if the gateway must stay read-only.

## Decision 5 — Authorization model

- **Decision**: `setUserRole` and `users` require `ctx.session.role === 'admin'` (throw `FORBIDDEN` otherwise). The `permissionChanged` subscription filters server-side: an admin receives all events; a non-admin receives only events where `userId === ctx.session.userId`.
- **Rationale**: FR-001/009 (server-side admin gate) and FR-011 (a user sees only their own updates). Filtering at the subscription resolver (via `pipe(filter(...))`) prevents leaking other users' changes even though all events share one Redis channel.
- **Alternatives**: Per-user Redis channels — rejected — more channels/bookkeeping; one channel + server-side filter is simpler and the volume is low.

## Decision 6 — Last-admin protection

- **Decision**: Before demoting an admin, the mutation counts admins (`SELECT count(*) ... WHERE role='admin'`); if the target is the only admin and the new role isn't admin, reject with a clear error.
- **Rationale**: FR-008 / SC-005 — never lock out all administration.

## Decision 7 — Front-end subscription client: `graphql-sse`

- **Decision**: Use the `graphql-sse` client in front-auth with `credentials: 'include'` so the cookie authenticates the SSE stream. Admin panel subscribes for all changes; dashboard subscribes for the current user's.
- **Rationale**: Matches the Yoga SSE transport, tiny, framework-agnostic (works in a Next.js client component). Cookie-based auth needs no token plumbing.
- **Alternatives**: Apollo/urql with an SSE exchange — rejected — heavier than needed for one subscription.

## Resolved unknowns summary

| Topic | Resolution |
|-------|-----------|
| Transport | GraphQL subscriptions over SSE (Yoga built-in) |
| Fanout | Redis pub/sub (`@graphql-yoga/redis-event-target`) |
| Apply to live sessions | `user_sessions:<userId>` reverse index + rewrite role with KEEPTTL |
| Mutation location | Gateway + own `pg` pool |
| Authz | admin-only mutation/query; subscription filtered per subscriber |
| Lockout safety | last-admin guard before demotion |
| Client | `graphql-sse` with cookie credentials |
