import type { ErrorRequestHandler } from "express";
import { AppError } from "../lib/errors.js";

// Central error mapping. AppError carries a safe code+message → its HTTP status;
// anything else is masked as a 500 so internals never leak to the gateway.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ code: err.code, error: err.message });
    return;
  }
  console.error("[auth] unhandled error:", err instanceof Error ? err.message : err);
  res.status(500).json({ error: "internal error" });
};
