import type { GraphQLContext, Session } from "../../../types.js";
import redis from "../../../lib/redis.js";
import { pubsub } from "../../../lib/pubsub.js";
import { freshenSession } from "../../../services/session.service.js";
import { unauthenticated } from "../../../lib/errors.js";

const SESSION_PREFIX = "session:";

export const realtimeResolvers = {
  Subscription: {
    permissionChanged: {
      subscribe: async function* (_p: unknown, _a: unknown, ctx: GraphQLContext) {
        if (!ctx.session) throw unauthenticated();
        const sid = ctx.sid;
        for await (const payload of pubsub.subscribe("permissionChanged")) {
          // Re-read + freshen the viewer's session each event so a demotion
          // (now a gen bump, not a session rewrite) takes effect immediately,
          // and the stream stops if their session is gone or deleted.
          const raw = sid ? await redis.get(SESSION_PREFIX + sid) : null;
          if (!raw) return;
          const live = await freshenSession(JSON.parse(raw) as Session);
          if (!live) return;
          if (live.role === "admin" || payload.userId === live.userId) {
            yield { permissionChanged: payload };
          }
        }
      },
    },
  },
};
