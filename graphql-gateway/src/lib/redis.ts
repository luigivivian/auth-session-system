import { Redis } from "ioredis";
import { env } from "../config/env.js";

// Single read-only client (ACL user `gateway`): GETEX to slide session TTLs and
// reads of the reverse index. All writes go through the auth service.
const redis = new Redis(env.REDIS_URL);

redis.on("connect", () => console.log("[graphql][redis] connected"));
redis.on("error", (err) => console.error("[graphql][redis] error:", err.message));

export default redis;
