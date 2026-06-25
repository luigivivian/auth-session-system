import type { User } from "@prisma/client";

// The shape the gateway receives — never includes the password hash.
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
}

export const toPublicUser = (u: User): PublicUser => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  permissions: u.permissions,
});
