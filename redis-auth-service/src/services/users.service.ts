import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { hashPassword } from "../lib/password.js";
import { AppError } from "../lib/errors.js";
import { toPublicUser, type PublicUser } from "../models/user.model.js";
import { bumpUserGen, invalidateUserSessions } from "./session.service.js";

const ADMIN_LOCK_KEY = 911;
const isNotFound = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025";

// Serialize admin-count-sensitive writes: with the lock held, the read of the
// admin count and the write are race-free, so concurrent demotions/deletes
// can't both pass the "more than one admin" check and reach zero.
function withAdminLock<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_LOCK_KEY})`;
    return fn(tx);
  });
}

export async function createUser(input: {
  email: string;
  name: string;
  password: string;
  role: string;
  permissions: string[];
}): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await prisma.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        name: input.name,
        passwordHash,
        role: input.role,
        permissions: input.permissions,
      },
    });
    return toPublicUser(user);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new AppError("EMAIL_EXISTS", "email already exists");
    }
    throw e;
  }
}

export async function updateUserName(userId: string, name: string): Promise<PublicUser> {
  try {
    const user = await prisma.user.update({ where: { id: userId }, data: { name } });
    await bumpUserGen(userId); // name is mirrored in the session snapshot
    return toPublicUser(user);
  } catch (e) {
    if (isNotFound(e)) throw new AppError("NOT_FOUND", "user not found");
    throw e;
  }
}

export async function deleteUser(userId: string): Promise<PublicUser> {
  const removed = await withAdminLock(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: userId } });
    if (!target) throw new AppError("NOT_FOUND", "user not found");
    if (target.role === "admin") {
      const admins = await tx.user.count({ where: { role: "admin" } });
      if (admins <= 1) throw new AppError("LAST_ADMIN", "cannot remove the last admin");
    }
    await tx.user.delete({ where: { id: userId } });
    return target;
  });
  await invalidateUserSessions(userId); // force-logout the deleted user's sessions
  return toPublicUser(removed);
}

export async function setUserRole(userId: string, role: string): Promise<PublicUser> {
  const updated = await withAdminLock(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: userId } });
    if (!target) throw new AppError("NOT_FOUND", "user not found");
    // The only blocked transition is demoting the final admin.
    if (target.role === "admin" && role !== "admin") {
      const admins = await tx.user.count({ where: { role: "admin" } });
      if (admins <= 1) throw new AppError("LAST_ADMIN", "cannot remove the last admin");
    }
    return tx.user.update({ where: { id: userId }, data: { role } });
  });
  await bumpUserGen(userId);
  return toPublicUser(updated);
}

export async function setUserPermissions(
  userId: string,
  permissions: string[],
): Promise<PublicUser> {
  try {
    const user = await prisma.user.update({ where: { id: userId }, data: { permissions } });
    await bumpUserGen(userId);
    return toPublicUser(user);
  } catch (e) {
    if (isNotFound(e)) throw new AppError("NOT_FOUND", "user not found");
    throw e;
  }
}
