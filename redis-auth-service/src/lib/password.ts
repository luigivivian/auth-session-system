import bcrypt from "bcryptjs";

const COST = 12;
// Compared against when no user matches, so unknown-email and wrong-password
// cost the same (no bcrypt-timing side channel).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", COST);

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, COST);

// Always runs exactly one compare (against DUMMY_HASH when there is no hash) so
// the caller's timing does not reveal whether the account exists.
export async function verifyPassword(plain: string, hash: string | null): Promise<boolean> {
  try {
    return await bcrypt.compare(plain, hash ?? DUMMY_HASH);
  } catch {
    return false;
  }
}
