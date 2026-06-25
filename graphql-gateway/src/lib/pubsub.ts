import { createPubSub } from "graphql-yoga";
import { createRedisEventTarget } from "@graphql-yoga/redis-event-target";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import type { PermissionChangeEvent } from "../types.js";

// Redis-backed event target so subscription fan-out works across gateway
// instances (the events live in Redis pub/sub, not in process memory).
const publishClient = new Redis(env.REDIS_URL);
const subscribeClient = new Redis(env.REDIS_URL);

// Both clients need an error listener — an unhandled 'error' on an ioredis
// EventEmitter would crash the process on a dropped connection.
publishClient.on("error", (err) => console.error("[graphql][pubsub] publish error:", err.message));
subscribeClient.on("error", (err) => console.error("[graphql][pubsub] subscribe error:", err.message));

type Channels = {
  permissionChanged: [PermissionChangeEvent];
};

export const pubsub = createPubSub<Channels>({
  eventTarget: createRedisEventTarget({ publishClient, subscribeClient }),
});
