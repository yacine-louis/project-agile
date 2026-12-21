export const ROLES = ["student", "teacher", "supervisor", "responsable"] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  student: "Étudiant",
  teacher: "Enseignant",
  supervisor: "Encadrant",
  responsable: "Responsable PFE",
};

/** Public (client-safe) view of a user — never includes the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
}

/** Study levels a student can declare on their profile. */
export const STUDENT_LEVELS = [
  "Licence 1",
  "Licence 2",
  "Licence 3",
  "Master 1",
  "Master 2",
] as const;

export type StudentLevel = (typeof STUDENT_LEVELS)[number];

/**
 * Profile fields each role may consult/update on their *own* profile.
 * `role`, `isActive` and credentials are never self-editable. The server
 * functions enforce this list; the UI only renders these fields.
 */
export const PROFILE_EDITABLE_FIELDS: Record<
  Role,
  readonly ("name" | "email" | "phone" | "studentNumber" | "program" | "level" | "department" | "specialty")[]
> = {
  student: ["name", "email", "phone", "studentNumber", "program", "level"],
  teacher: ["name", "email", "phone", "department", "specialty"],
  supervisor: ["name", "email", "phone", "department", "specialty"],
  responsable: ["name", "email", "phone", "department"],
};

/** Own profile as shown on the profile page — never includes the password hash. */
export interface UserProfile extends PublicUser {
  phone: string | null;
  studentNumber: string | null;
  program: string | null;
  level: string | null;
  department: string | null;
  specialty: string | null;
  createdAt: string;
}

/** Account as managed by a PFE manager (responsable) — no password hash. */
export interface ManagedUser extends PublicUser {
  createdAt: string;
}

export function dashboardForRole(role: Role): string {
  return `/dashboard/${role}`;
}
