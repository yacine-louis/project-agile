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

const SEED_USERS: Array<{
  email: string;
  name: string;
  role: Role;
  phone?: string;
  studentNumber?: string;
  program?: string;
  level?: string;
  department?: string;
  specialty?: string;
}> = [
  {
    email: "student@univ.edu",
    name: "Alice Étudiante",
    role: "student",
    phone: "+212 6 61 00 00 01",
    studentNumber: "22012345",
    program: "Informatique",
    level: "Master 2",
  },
  {
    email: "teacher@univ.edu",
    name: "Karim Enseignant",
    role: "teacher",
    phone: "+212 6 61 00 00 02",
    department: "Informatique",
    specialty: "Bases de données",
  },
  {
    email: "supervisor@univ.edu",
    name: "Sara Encadrante",
    role: "supervisor",
    phone: "+212 6 61 00 00 03",
    department: "Informatique",
    specialty: "Intelligence artificielle",
  },
  {
    email: "responsable@univ.edu",
    name: "Mohamed Responsable",
    role: "responsable",
    phone: "+212 6 61 00 00 04",
    department: "Informatique",
  },
  // Second student account: needed to form a complete binôme (Module 3).
  {
    email: "student2@univ.edu",
    name: "Bob Étudiant",
    role: "student",
    phone: "+212 6 61 00 00 05",
    studentNumber: "22012346",
    program: "Informatique",
    level: "Master 2",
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
