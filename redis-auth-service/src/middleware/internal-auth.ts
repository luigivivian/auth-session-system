import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";

// The service has no public port; this proves the caller is the gateway (and
// not another container on the internal network). Constant-time compare.
export const internalAuth: RequestHandler = (req, res, next) => {
  const got = Buffer.from(req.get("x-internal-token") ?? "");
  const want = Buffer.from(env.INTERNAL_TOKEN);
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  next();
};
