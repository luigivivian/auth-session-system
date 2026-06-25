import type { RequestHandler } from "express";

// Express 4 doesn't await handlers; this forwards rejections to the error
// middleware so controllers can stay `async` and just throw AppError.
export const asyncHandler =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);
