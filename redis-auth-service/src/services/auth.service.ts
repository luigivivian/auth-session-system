import { prisma } from "../lib/prisma.js";
import { verifyPassword } from "../lib/password.js";
import { AppError } from "../lib/errors.js";
import { toPublicUser, type PublicUser } from "../models/user.model.js";
import { createSession, destroySession } from "./session.service.js";
import { isLoginBlocked, recordLoginFailure, clearLoginFailures } from "./ratelimit.service.js";

export async function login(
  email: string,
  password: string,
  ip: string,
): Promise<{ user: PublicUser; sid: string }> {
  const normEmail = email.trim().toLowerCase();
  if (await isLoginBlocked(ip, normEmail)) {
    throw new AppError("RATE_LIMITED", "too many attempts");
  }
  const user = await prisma.user.findUnique({ where: { email: normEmail } });
  // Always one compare (DUMMY_HASH when no user) so timing doesn't disclose
  // whether the account exists; the user check is separate from the compare.
  const ok = await verifyPassword(password, user?.passwordHash ?? null);
  if (!ok || !user) {
    await recordLoginFailure(ip, normEmail);
    throw new AppError("UNAUTHENTICATED", "invalid credentials");
  }
  await clearLoginFailures(normEmail);
  const pub = toPublicUser(user);
  const { sid } = await createSession(pub);
  return { user: pub, sid };
}

export const logout = (sid: string | undefined): Promise<void> => destroySession(sid);
