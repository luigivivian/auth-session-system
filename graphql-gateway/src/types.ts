// Shared domain types for the gateway. Kept in one module so services, the
// context factory, and resolvers all reference the same shapes without cycles.

// The opaque session as stored in Redis (`session:<sid>`), JSON-encoded.
export interface Session {
  userId: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  gen?: number;
  createdAt: number;
}

// Per-request GraphQL context built in graphql/context.ts.
export interface GraphQLContext {
  sid: string | null;
  session: Session | null;
  clientIp: string;
  setCookie: (cookie: string) => void;
}

// A user row as returned by the internal write API (redis-auth-service).
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
}

// Realtime payload published on a role/permission/delete change.
export interface PermissionChangeEvent {
  userId: string;
  email: string;
  role: string;
  permissions: string[];
  deleted: boolean;
  changedBy: string;
  at: string;
}
