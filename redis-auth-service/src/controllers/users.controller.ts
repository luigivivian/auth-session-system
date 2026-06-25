import type { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import * as usersService from "../services/users.service.js";

// The gateway already authorized the caller and validated business rules; these
// schemas just assert the wire shape (defense in depth at the boundary).
const createSchema = z.object({
  email: z.string().min(1),
  name: z.string().min(1),
  password: z.string().min(1),
  role: z.string().min(1),
  permissions: z.array(z.string()),
});

function requireId(req: Request): string {
  const { id } = req.params;
  if (!id) throw new AppError("BAD_REQUEST", "missing user id");
  return id;
}

export async function create(req: Request, res: Response): Promise<void> {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError("BAD_REQUEST", "invalid user payload");
  res.json({ user: await usersService.createUser(parsed.data) });
}

export async function updateName(req: Request, res: Response): Promise<void> {
  const name = z.string().min(1).safeParse(req.body?.name);
  if (!name.success) throw new AppError("BAD_REQUEST", "name is required");
  res.json({ user: await usersService.updateUserName(requireId(req), name.data) });
}

export async function remove(req: Request, res: Response): Promise<void> {
  res.json({ user: await usersService.deleteUser(requireId(req)) });
}

export async function setRole(req: Request, res: Response): Promise<void> {
  const role = z.string().min(1).safeParse(req.body?.role);
  if (!role.success) throw new AppError("BAD_REQUEST", "role is required");
  res.json({ user: await usersService.setUserRole(requireId(req), role.data) });
}

export async function setPermissions(req: Request, res: Response): Promise<void> {
  const perms = z.array(z.string()).safeParse(req.body?.permissions);
  if (!perms.success) throw new AppError("BAD_REQUEST", "permissions must be an array");
  res.json({ user: await usersService.setUserPermissions(requireId(req), perms.data) });
}
