import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { redis } from "./lib/redis.js";

const server = createApp().listen(env.PORT, () =>
  console.log(`[auth] internal write API on :${env.PORT}`),
);

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    console.log(`[auth] ${sig} received, shutting down`);
    server.close(async () => {
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
      process.exit(0);
    });
  });
}
