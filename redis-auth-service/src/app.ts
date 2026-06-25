import express, { type Express } from "express";
import healthRoutes from "./routes/health.routes.js";
import routes from "./routes/index.js";
import { errorHandler } from "./middleware/error-handler.js";

export function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use(healthRoutes); // /health — unauthenticated (docker healthcheck)
  app.use(routes); //       /internal/* — token-gated write API
  app.use(errorHandler);
  return app;
}
