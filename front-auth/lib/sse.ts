import { createClient } from "graphql-sse";
import { GRAPHQL_URL } from "./api";

export type PermissionChange = {
  userId: string;
  email: string;
  role: string;
  permissions: string[];
  deleted: boolean;
  changedBy: string;
  at: string;
};

// SSE subscription client. `credentials: "include"` sends the httpOnly cookie so
// the gateway authenticates the stream (and filters events per subscriber).
// graphql-sse uses fetch (not EventSource), so it can send the CSRF header the
// gateway's csrf-prevention plugin requires.
const client = createClient({
  url: GRAPHQL_URL,
  credentials: "include",
  headers: { "x-graphql-yoga-csrf": "1" },
});

// Returns an unsubscribe function.
export function subscribePermissionChanged(onEvent: (e: PermissionChange) => void) {
  return client.subscribe<{ permissionChanged: PermissionChange }>(
    {
      query:
        "subscription { permissionChanged { userId email role permissions deleted changedBy at } }",
    },
    {
      next: ({ data }) => {
        if (data?.permissionChanged) onEvent(data.permissionChanged);
      },
      error: () => {},
      complete: () => {},
    },
  );
}
