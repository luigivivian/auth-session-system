import { createServer } from "node:http";
import { createApp } from "./app.js";
import redis from "./lib/redis.js";
import { env } from "./config/env.js";

// Importing ./config/env validates the environment at module load and exits the
// process on a missing/invalid var (e.g. no INTERNAL_TOKEN) — fail at boot, not
// at the first request.
const yoga = createApp();
const server = createServer(yoga);

server.listen(env.PORT, () => {
  console.log(`[graphql] listening on :${env.PORT}/graphql`);
});

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    console.log(`[graphql] ${sig} received, shutting down`);
    server.close(async () => {
      await redis.quit();
      process.exit(0);
    });
  });
}
