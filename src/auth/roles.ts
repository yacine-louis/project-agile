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
}

export function dashboardForRole(role: Role): string {
  return `/dashboard/${role}`;
}
