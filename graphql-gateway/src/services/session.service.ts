import redis from "../lib/redis.js";
import { query } from "../lib/db.js";
import type { Session } from "../types.js";

const SESSION_PREFIX = "session:";
const USER_SESSIONS_PREFIX = "user_sessions:";
const USER_GEN_PREFIX = "user_gen:";

// Version-based invalidation: if the user's generation advanced past the
// session's snapshot, its role/name/permissions are stale — re-read them from
// Postgres (read-only). A missing user means the account was deleted: return
// null so the caller drops the session. Unchanged users stay Redis-only.
export async function freshenSession(session: Session): Promise<Session | null> {
  const cur = Number((await redis.get(USER_GEN_PREFIX + session.userId)) || 0);
  if ((session.gen || 0) >= cur) return session;
  const { rows } = await query("SELECT name, role, permissions FROM users WHERE id = $1", [
    session.userId,
  ]);
  const row = rows[0];
  if (!row) return null;
  return { ...session, name: row.name, role: row.role, permissions: row.permissions, gen: cur };
}

// True if the user currently has at least one LIVE session. Read-only: the
// gateway never writes Redis (all session writes go through the auth service),
// so stale sids in the reverse index are tolerated — they just read as expired.
export async function userHasSession(userId: string): Promise<boolean> {
  const sids = await redis.smembers(USER_SESSIONS_PREFIX + userId);
  for (const sid of sids) {
    if (await redis.exists(SESSION_PREFIX + sid)) return true;
  }
  return false;
}
