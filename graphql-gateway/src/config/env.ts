import { z } from "zod";

// Fail-closed env validation: the process refuses to boot on a missing/invalid
// var rather than failing at the first request. INTERNAL_TOKEN must be present
// (and ≥16 chars, matching the auth service) — without it the gateway cannot
// reach the write API.
const schema = z.object({
  PORT: z.coerce.number().default(4001),
  NODE_ENV: z.string().default("development"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  SESSION_TTL: z.coerce.number().default(3600),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  COOKIE_NAME: z.string().default("sid"),
  AUTH_SERVICE_URL: z.string().default("http://redis-auth-service:4000"),
  INTERNAL_TOKEN: z.string().min(16, "INTERNAL_TOKEN must be at least 16 chars"),
  // Plain string compare (not z.coerce.boolean, which treats "false" as true).
  TRUST_PROXY: z
    .string()
    .default("false")
    .transform((v) => v === "true"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const detail = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
  console.error(`[graphql] invalid environment:\n${detail}`);
  process.exit(1);
}

export const env = parsed.data;
export const IS_PROD = env.NODE_ENV === "production";
