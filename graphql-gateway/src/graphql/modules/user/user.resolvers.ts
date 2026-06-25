import type { GraphQLContext } from "../../../types.js";
import { query } from "../../../lib/db.js";
import { userHasSession } from "../../../services/session.service.js";
import { requireAdmin, requireCapability } from "../../../services/authz.js";
import { publishPermissionChange } from "../realtime/events.js";
import * as authService from "../../../services/internal-client.js";
import { badInput } from "../../../lib/errors.js";

const ROLES = ["admin", "user"];
const CAPS = ["users:list", "users:create", "users:update", "users:delete"];

export const userResolvers = {
  Query: {
    users: async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
      requireCapability(ctx, "users:list");
      const { rows } = await query(
        "SELECT id, email, name, role, permissions FROM users ORDER BY email",
      );
      return Promise.all(
        rows.map(async (u) => ({ ...u, hasSession: await userHasSession(u.id) })),
      );
    },
  },
  Mutation: {
    createUser: async (
      _p: unknown,
      args: {
        email: string;
        name: string;
        password: string;
        role?: string | null;
        permissions?: string[] | null;
      },
      ctx: GraphQLContext,
    ) => {
      requireCapability(ctx, "users:create");
      const { email, name, password, role, permissions } = args;
      if (!email || !name || !password) throw badInput("email, name and password are required");

      // Only admins may set role/permissions on create; others get defaults.
      const isAdmin = ctx.session.role === "admin";
      const newRole = isAdmin && role ? role : "user";
      if (!ROLES.includes(newRole)) throw badInput("invalid role");
      // Validate any provided permissions even though non-admins' are discarded.
      if (Array.isArray(permissions)) {
        for (const p of permissions) {
          if (!CAPS.includes(p)) throw badInput(`unknown capability: ${p}`);
        }
      }
      const newPerms = isAdmin && Array.isArray(permissions) ? [...new Set(permissions)] : [];

      const { user } = await authService.createUser({
        email,
        name,
        password,
        role: newRole,
        permissions: newPerms,
      });
      return { ...user, hasSession: false };
    },

    updateUser: async (
      _p: unknown,
      args: { userId: string; name: string },
      ctx: GraphQLContext,
    ) => {
      requireCapability(ctx, "users:update");
      // Auth service runs the UPDATE; the gateway publishes the realtime event
      // and reports session liveness.
      const { user } = await authService.updateUser(args.userId, args.name);
      publishPermissionChange(user, ctx);
      return { ...user, hasSession: await userHasSession(user.id) };
    },

    deleteUser: async (_p: unknown, args: { userId: string }, ctx: GraphQLContext) => {
      requireCapability(ctx, "users:delete");
      if (args.userId === ctx.session.userId) throw badInput("cannot delete your own account");
      // Auth service enforces the last-admin guard and invalidates sessions.
      const { user } = await authService.deleteUser(args.userId);
      publishPermissionChange(user, ctx, true);
      return true;
    },

    setUserRole: async (
      _p: unknown,
      args: { userId: string; role: string },
      ctx: GraphQLContext,
    ) => {
      requireAdmin(ctx);
      if (!ROLES.includes(args.role)) throw badInput("invalid role");
      const { user } = await authService.setUserRole(args.userId, args.role);
      publishPermissionChange(user, ctx);
      return { ...user, hasSession: await userHasSession(user.id) };
    },

    setUserPermissions: async (
      _p: unknown,
      args: { userId: string; permissions: string[] },
      ctx: GraphQLContext,
    ) => {
      requireAdmin(ctx);
      for (const p of args.permissions) {
        if (!CAPS.includes(p)) throw badInput(`unknown capability: ${p}`);
      }
      const unique = [...new Set(args.permissions)];
      const { user } = await authService.setUserPermissions(args.userId, unique);
      publishPermissionChange(user, ctx);
      return { ...user, hasSession: await userHasSession(user.id) };
    },
  },
};
