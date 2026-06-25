import pg from "pg";
import { env } from "../config/env.js";

// Read-only Postgres role `gateway_ro` (column-level SELECT, no password_hash).
const pool = new pg.Pool({ connectionString: env.DATABASE_URL });

pool.on("error", (err) => console.error("[graphql][db] pool error:", err.message));

export function query(text: string, params?: unknown[]) {
  return pool.query(text, params as never);
}

export default pool;
