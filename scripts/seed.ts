/**
 * Dev seed: one user per role.
 * Run with: pnpm db:push && pnpm script scripts/seed.ts
 * Password for every account (dev only): password123
 */
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { users } from "../src/db/schema";
import { hashPassword } from "../src/auth/password.server";
import type { Role } from "../src/auth/roles";

const SEED_USERS: Array<{ email: string; name: string; role: Role }> = [
  { email: "student@univ.edu", name: "Alice Étudiante", role: "student" },
  { email: "teacher@univ.edu", name: "Karim Enseignant", role: "teacher" },
  {
    email: "supervisor@univ.edu",
    name: "Sara Encadrante",
    role: "supervisor",
  },
  {
    email: "responsable@univ.edu",
    name: "Mohamed Responsable",
    role: "responsable",
  },
];

const passwordHash = await hashPassword("password123");

for (const seed of SEED_USERS) {
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, seed.email))
    .limit(1);
  if (existing.length > 0) {
    console.log(`skip (exists): ${seed.email}`);
    continue;
  }
  await db.insert(users).values({ ...seed, passwordHash });
  console.log(`created: ${seed.email} (${seed.role})`);
}
console.log("Seed done. Password for all accounts: password123");
