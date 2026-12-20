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

/** Account as managed by a PFE manager (responsable) — no password hash. */
export interface ManagedUser extends PublicUser {
  createdAt: string;
}

export function dashboardForRole(role: Role): string {
  return `/dashboard/${role}`;
}
