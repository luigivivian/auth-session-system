import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Idempotent default accounts. Run with `npm run seed` (node dist/seed.js).
const prisma = new PrismaClient();

const accounts = [
  { email: "admin@example.com", password: "admin123", name: "Admin", role: "admin" },
  { email: "user@example.com", password: "user123", name: "Regular User", role: "user" },
];

async function seed(): Promise<void> {
  for (const a of accounts) {
    const passwordHash = await bcrypt.hash(a.password, 12);
    const u = await prisma.user.upsert({
      where: { email: a.email },
      update: {},
      create: { email: a.email, passwordHash, name: a.name, role: a.role },
    });
    console.log(`seeded ${u.email}`);
  }
  await prisma.$disconnect();
}

seed().catch((e) => {
  console.error("[seed] failed:", e);
  process.exit(1);
});
