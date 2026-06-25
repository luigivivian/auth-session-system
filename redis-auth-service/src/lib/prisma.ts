import { PrismaClient } from "@prisma/client";

// Single client for the process. Connects as the least-privilege `auth_rw`
// Postgres role (DATABASE_URL) — DML on `users` only.
export const prisma = new PrismaClient();
