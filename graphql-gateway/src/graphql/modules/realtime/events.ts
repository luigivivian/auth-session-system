import { pubsub } from "../../../lib/pubsub.js";
import type { AuthUser } from "../../../types.js";
import type { AuthedContext } from "../../../services/authz.js";

// Single place that builds + publishes the realtime payload, so every user
// mutation emits the same event shape. `changedBy` is the acting viewer.
export function publishPermissionChange(
  row: AuthUser,
  ctx: AuthedContext,
  deleted = false,
): void {
  pubsub.publish("permissionChanged", {
    userId: row.id,
    email: row.email,
    role: row.role,
    permissions: row.permissions ?? [],
    deleted,
    changedBy: ctx.session.userId,
    at: new Date().toISOString(),
  });
}
