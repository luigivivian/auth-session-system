import type { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import * as authService from "../services/auth.service.js";

const loginSchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
  ip: z.string().optional(),
});

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError("BAD_REQUEST", "email and password are required");
  const { email, password, ip } = parsed.data;
  res.json(await authService.login(email, password, ip ?? "unknown"));
}

export async function logout(req: Request, res: Response): Promise<void> {
  const sid = z.string().safeParse(req.body?.sid);
  await authService.logout(sid.success ? sid.data : undefined);
  res.json({ ok: true });
}
