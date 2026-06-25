import { Redis } from "ioredis";
import { env } from "../config/env.js";

// Connects as the `auth` ACL user (REDIS_URL) — read/write on session,
// user_sessions, user_gen and rate-limit keys.
export const redis = new Redis(env.REDIS_URL);

redis.on("connect", () => console.log("[auth][redis] connected"));
redis.on("error", (err: Error) => console.error("[auth][redis] error:", err.message));
