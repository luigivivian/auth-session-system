import type { GraphQLContext } from "../../../types.js";
import { unauthenticated } from "../../../lib/errors.js";

export const dashboardResolvers = {
  Query: {
    dashboard: (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
      if (!ctx.session) throw unauthenticated();
      const ageSeconds = Math.round((Date.now() - ctx.session.createdAt) / 1000);
      return {
        welcome: `Welcome back, ${ctx.session.name}`,
        stats: [
          { label: "Role", value: ctx.session.role },
          { label: "Session age", value: `${ageSeconds}s` },
          { label: "User ID", value: ctx.session.userId },
        ],
      };
    },
  },
};
