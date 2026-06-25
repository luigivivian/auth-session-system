import { z } from "zod";

// Typed, validated environment. Fails closed: a missing INTERNAL_TOKEN (or any
// malformed value) aborts startup instead of degrading silently.
const schema = z.object({
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  SESSION_TTL: z.coerce.number().default(3600),
  INTERNAL_TOKEN: z.string().min(16, "INTERNAL_TOKEN must be set and at least 16 chars"),
  LOGIN_RL_WINDOW: z.coerce.number().default(900),
  LOGIN_RL_EMAIL_MAX: z.coerce.number().default(5),
  LOGIN_RL_IP_MAX: z.coerce.number().default(30),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("[auth] invalid environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
