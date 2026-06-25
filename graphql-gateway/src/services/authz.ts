import type { GraphQLContext, Session } from "../types.js";
import { unauthenticated, forbidden } from "../lib/errors.js";

// Context with a guaranteed-present session — the assertion guards below narrow
// `ctx` to this so resolvers can read ctx.session without a null check.
export type AuthedContext = GraphQLContext & { session: Session };

// Effective capability: admins implicitly hold every capability.
export function hasCapability(session: Session | null, cap: string): boolean {
  if (!session) return false;
  if (session.role === "admin") return true;
  return session.permissions.includes(cap);
}

export function requireAuth(ctx: GraphQLContext): asserts ctx is AuthedContext {
  if (!ctx.session) throw unauthenticated();
}

export function requireAdmin(ctx: GraphQLContext): asserts ctx is AuthedContext {
  requireAuth(ctx);
  if (ctx.session.role !== "admin") throw forbidden("Admin only");
}

// Generic forbidden — does not disclose whether the target resource exists.
export function requireCapability(ctx: GraphQLContext, cap: string): asserts ctx is AuthedContext {
  requireAuth(ctx);
  if (!hasCapability(ctx.session, cap)) throw forbidden();
}
