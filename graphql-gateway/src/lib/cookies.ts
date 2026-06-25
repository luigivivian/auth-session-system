import type { Plugin } from "graphql-yoga";
import { env, IS_PROD } from "../config/env.js";

// Lets GraphQL resolvers set HTTP cookies on the Yoga response. Resolvers can't
// touch response headers directly, so a mutation stashes Set-Cookie strings in a
// per-request buffer and the onResponse plugin writes them out. Keyed by the
// Request object (same instance the context factory sees) → auto-GC'd, no leaks.
const store = new WeakMap<Request, string[]>();

export function seedRequest(request: Request): void {
  store.set(request, []);
}

export function pushCookie(request: Request, str: string): void {
  store.get(request)?.push(str);
}

export function buildSessionCookie(sid: string): string {
  let c = `${env.COOKIE_NAME}=${sid}; HttpOnly; Path=/; Max-Age=${env.SESSION_TTL}; SameSite=Lax`;
  if (IS_PROD) c += "; Secure";
  return c;
}

export function clearSessionCookie(): string {
  // Attributes must match the set-cookie (incl. Secure) for the browser to delete it.
  let c = `${env.COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`;
  if (IS_PROD) c += "; Secure";
  return c;
}

export const cookiesPlugin: Plugin = {
  onResponse({ request, response }) {
    const arr = store.get(request);
    if (arr) for (const c of arr) response.headers.append("Set-Cookie", c);
  },
};
