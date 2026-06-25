import redis from "../lib/redis.js";
import { freshenSession } from "../services/session.service.js";
import { seedRequest, pushCookie } from "../lib/cookies.js";
import { env } from "../config/env.js";
import type { GraphQLContext, Session } from "../types.js";

const SESSION_PREFIX = "session:";

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

type ContextInput = {
  request: Request;
  req?: { socket?: { remoteAddress?: string } };
};

// Per-request context: read the opaque session id from the cookie and resolve it
// against Redis (GETEX slides the TTL atomically, so active users stay logged in),
// then version-freshen it. `setCookie` lets the login/logout mutations emit cookies.
export async function buildContext({ request, req }: ContextInput): Promise<GraphQLContext> {
  seedRequest(request);
  const cookies = parseCookies(request.headers.get("cookie"));
  const sid = cookies[env.COOKIE_NAME] ?? null;

  let session: Session | null = null;
  if (sid) {
    const raw = await redis.getex(SESSION_PREFIX + sid, "EX", env.SESSION_TTL);
    if (raw) session = await freshenSession(JSON.parse(raw) as Session);
  }

  // Real client address for login rate-limiting. Only honour X-Forwarded-For
  // behind a trusted proxy (TRUST_PROXY); otherwise it is attacker-controlled.
  const xff = env.TRUST_PROXY ? request.headers.get("x-forwarded-for") : null;
  const clientIp = (xff ? xff.split(",")[0] : req?.socket?.remoteAddress)?.trim() || "unknown";

  return { sid, session, clientIp, setCookie: (c: string) => pushCookie(request, c) };
}
