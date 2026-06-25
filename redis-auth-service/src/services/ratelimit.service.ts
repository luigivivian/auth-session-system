import { redis } from "../lib/redis.js";
import { env } from "../config/env.js";

const emailKey = (email: string) => `rl:login:email:${email}`;
const ipKey = (ip: string) => `rl:login:ip:${ip}`;

// Atomic INCR + first-time EXPIRE: a crash between the two would otherwise leave
// a counter with no TTL (permanent lockout).
const BUMP_LUA =
  "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n";

const bump = (key: string): Promise<unknown> =>
  redis.eval(BUMP_LUA, 1, key, String(env.LOGIN_RL_WINDOW));

// True if the email or the IP has already hit its cap this window. Sliding,
// auto-expiring — a throttle, not a permanent lock.
export async function isLoginBlocked(ip: string, email: string): Promise<boolean> {
  const [e, i] = await redis.mget(emailKey(email), ipKey(ip));
  return Number(e ?? 0) >= env.LOGIN_RL_EMAIL_MAX || Number(i ?? 0) >= env.LOGIN_RL_IP_MAX;
}

export async function recordLoginFailure(ip: string, email: string): Promise<void> {
  await bump(emailKey(email));
  await bump(ipKey(ip));
}

// Clear only the email counter on success: an IP spraying wrong passwords across
// accounts must not get a fresh budget just because one target logged in.
export const clearLoginFailures = (email: string): Promise<number> => redis.del(emailKey(email));
