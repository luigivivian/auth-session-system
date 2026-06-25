import { createYoga } from "graphql-yoga";
import { useCSRFPrevention } from "@graphql-yoga/plugin-csrf-prevention";
import { schema } from "./graphql/schema.js";
import { buildContext } from "./graphql/context.js";
import { cookiesPlugin } from "./lib/cookies.js";
import { env } from "./config/env.js";

// Assembles the Yoga app: schema + CORS + CSRF prevention + cookie egress +
// per-request session context. Kept separate from index.ts so the HTTP server
// (and any test harness) can mount the same app.
export function createApp() {
  return createYoga({
    schema,
    graphqlEndpoint: "/graphql",
    cors: { origin: env.CORS_ORIGIN, credentials: true },
    // CSRF prevention: require the custom header below, which forces a CORS
    // preflight cross-origin — so a third-party page cannot forge requests with
    // the session cookie. Clients (front-auth fetch + graphql-sse) send it.
    plugins: [useCSRFPrevention({ requestHeaders: ["x-graphql-yoga-csrf"] }), cookiesPlugin],
    context: buildContext,
  });
}
