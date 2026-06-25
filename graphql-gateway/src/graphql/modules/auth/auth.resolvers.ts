import type { GraphQLContext, Session } from "../../../types.js";
import * as authService from "../../../services/internal-client.js";
import { buildSessionCookie, clearSessionCookie } from "../../../lib/cookies.js";
import { badInput } from "../../../lib/errors.js";

function toUser(session: Session) {
  return {
    id: session.userId,
    email: session.email,
    name: session.name,
    role: session.role,
    permissions: session.permissions ?? [],
  };
}

export const authResolvers = {
  Query: {
    me: (_p: unknown, _a: unknown, ctx: GraphQLContext) =>
      ctx.session ? toUser(ctx.session) : null,
  },
  Mutation: {
    login: async (
      _p: unknown,
      args: { email: string; password: string },
      ctx: GraphQLContext,
    ) => {
      if (!args.email || !args.password) throw badInput("email and password are required");
      // Auth service verifies the password (constant-time), rate-limits by
      // ip+email, creates the session, returns the sid; gateway sets the cookie.
      const { user, sid } = await authService.login(args.email, args.password, ctx.clientIp);
      ctx.setCookie(buildSessionCookie(sid));
      return user;
    },

    logout: async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
      // Fail-safe: always clear the browser cookie, even if server-side session
      // destroy fails (e.g. a Redis blip). The session lapses via TTL.
      ctx.setCookie(clearSessionCookie());
      if (ctx.sid) {
        try {
          await authService.logout(ctx.sid);
        } catch (err) {
          // Best-effort: client is already logged out. Log so a persistent
          // failure is visible rather than silently swallowed.
          console.warn("[graphql][logout] server cleanup failed:", (err as Error).message);
        }
      }
      return true;
    },
  },
};
