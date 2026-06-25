import { env } from "../config/env.js";
import { gqlError } from "../lib/errors.js";
import type { AuthUser } from "../types.js";

// Client for the internal write API (redis-auth-service). The gateway owns
// authz + validation + the realtime/cookie layer; this service owns every
// session/user WRITE. It has no public port — the shared token proves to it
// that the caller is the gateway.

// Map a write-error code returned by the auth service to a GraphQL error.
const CODE_TO_ERROR: Record<string, () => never> = {
  EMAIL_EXISTS: () => {
    throw gqlError("email already exists", "BAD_USER_INPUT");
  },
  NOT_FOUND: () => {
    throw gqlError("user not found", "NOT_FOUND");
  },
  LAST_ADMIN: () => {
    throw gqlError("cannot remove the last admin", "LAST_ADMIN");
  },
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(env.AUTH_SERVICE_URL + path, {
      method,
      headers: { "content-type": "application/json", "x-internal-token": env.INTERNAL_TOKEN },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // auth service unreachable — never leak internal topology.
    throw gqlError("internal error", "INTERNAL_SERVER_ERROR");
  }

  const data = (await res.json().catch(() => ({}))) as { code?: string } & Record<string, unknown>;
  if (res.ok) return data as T;

  const mapped = data.code ? CODE_TO_ERROR[data.code] : undefined;
  if (mapped) mapped();
  if (res.status === 401) throw gqlError("invalid credentials", "UNAUTHENTICATED");
  if (res.status === 429) throw gqlError("too many attempts, try again later", "TOO_MANY_REQUESTS");
  // Static message: never forward the auth service's raw error string.
  if (res.status === 400) throw gqlError("bad request", "BAD_USER_INPUT");
  // 403 (token) and 500 are ops failures: mask them.
  throw gqlError("internal error", "INTERNAL_SERVER_ERROR");
}

export interface CreateUserInput {
  email: string;
  name: string;
  password: string;
  role: string;
  permissions: string[];
}

// Returns { user, sid }; throws UNAUTHENTICATED on bad credentials, or
// TOO_MANY_REQUESTS once the client trips the failed-login throttle.
export const login = (email: string, password: string, ip: string) =>
  call<{ user: AuthUser; sid: string }>("POST", "/internal/login", { email, password, ip });

export const logout = (sid: string) => call<unknown>("POST", "/internal/logout", { sid });

// All return { user } (full row: id, email, name, role, permissions).
export const createUser = (input: CreateUserInput) =>
  call<{ user: AuthUser }>("POST", "/internal/users", input);
export const updateUser = (userId: string, name: string) =>
  call<{ user: AuthUser }>("PATCH", `/internal/users/${userId}`, { name });
export const deleteUser = (userId: string) =>
  call<{ user: AuthUser }>("DELETE", `/internal/users/${userId}`);
export const setUserRole = (userId: string, role: string) =>
  call<{ user: AuthUser }>("POST", `/internal/users/${userId}/role`, { role });
export const setUserPermissions = (userId: string, permissions: string[]) =>
  call<{ user: AuthUser }>("POST", `/internal/users/${userId}/permissions`, { permissions });
