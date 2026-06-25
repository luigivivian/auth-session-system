import { randomBytes } from "node:crypto";
import { redis } from "../lib/redis.js";
import { env } from "../config/env.js";
import type { PublicUser } from "../models/user.model.js";

const SESSION = "session:";
const USER_SESSIONS = "user_sessions:";
const USER_GEN = "user_gen:";

// What lives in Redis under session:<sid>. role/permissions/name are a snapshot
// at mint time; `gen` lets a reader detect that snapshot is stale.
export interface SessionData {
  userId: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  gen: number;
  createdAt: number;
}

// Opaque, ~192-bit, URL-safe session id — the only thing the client holds.
const newSid = (): string => randomBytes(24).toString("base64url");

// Current invalidation generation for a user (0 = never changed).
export async function getUserGen(userId: string): Promise<number> {
  return Number((await redis.get(USER_GEN + userId)) ?? 0);
}

// Version-based invalidation: bump on every role/permission change so existing
// sessions are detected as stale on their next read (instead of rewriting every
// session). PERSISTENT (no TTL): a sliding session can outlive any fixed TTL, so
// the counter must never vanish before the sessions it invalidates — otherwise
// a stale session would read as fresh and keep elevated access. The cost is one
// small int per changed user.
export async function bumpUserGen(userId: string): Promise<void> {
  await redis.incr(USER_GEN + userId);
}

export async function createSession(user: PublicUser): Promise<{ sid: string; ttl: number }> {
  const sid = newSid();
  const data: SessionData = {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    permissions: user.permissions,
    gen: await getUserGen(user.id),
    createdAt: Date.now(),
  };
  // Prune dead sids, then index BEFORE writing the session key, so a failed
  // write leaves the benign residue (index entry without session) rather than a
  // live session missing from the presence index.
  await pruneUserSessions(user.id);
  await redis.sadd(USER_SESSIONS + user.id, sid);
  await redis.set(SESSION + sid, JSON.stringify(data), "EX", env.SESSION_TTL);
  return { sid, ttl: env.SESSION_TTL };
}

export async function destroySession(sid: string | undefined): Promise<void> {
  if (!sid) return;
  const raw = await redis.get(SESSION + sid);
  if (raw) {
    try {
      const { userId } = JSON.parse(raw) as SessionData;
      if (userId) await redis.srem(USER_SESSIONS + userId, sid);
    } catch {
      // ignore malformed payloads
    }
  }
  await redis.del(SESSION + sid);
}

// Force-logout every session of a user (on delete): delete the session keys via
// the reverse index, then drop the index. Robust and immediate — the delete path
// does not depend on the version counter.
export async function invalidateUserSessions(userId: string): Promise<void> {
  const setKey = USER_SESSIONS + userId;
  const sids = await redis.smembers(setKey);
  if (sids.length) await redis.del(...sids.map((s) => SESSION + s));
  await redis.del(setKey);
}

// Remove sids from the reverse index whose session key no longer exists.
export async function pruneUserSessions(userId: string): Promise<void> {
  const setKey = USER_SESSIONS + userId;
  const sids = await redis.smembers(setKey);
  for (const sid of sids) {
    if (!(await redis.exists(SESSION + sid))) await redis.srem(setKey, sid);
  }
}
