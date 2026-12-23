import type { Role } from "./roles";

/**
 * Role-Based Access Control (Module 1) — client-safe permission catalog.
 *
 * This module is pure (no server/db imports) so routes and components can
 * use it to show/hide UI. It is never the enforcement point: every server
 * function must re-check with `requirePermission` from
 * `~/auth/authorize.server`, which reads the role from the session/DB.
 *
 * A user's role (single `role` column on `users`) is assigned by the PFE
 * manager (`responsable`) from the user-admin page; permissions below are
 * the fixed matrix that role maps to.
 */

export interface PermissionDef {
  id: string;
  /** Module the permission belongs to (Modules 1–6 of the spec). */
  module: string;
  label: string;
}

export const PERMISSIONS = [
  // Module 1 — Utilisateurs et droits d'accès
  { id: "profile:readOwn", module: "Utilisateurs", label: "Consulter son propre profil" },
  { id: "profile:updateOwn", module: "Utilisateurs", label: "Modifier son propre profil" },
  { id: "users:read", module: "Utilisateurs", label: "Lister les comptes utilisateurs (admin)" },
  { id: "users:create", module: "Utilisateurs", label: "Créer des comptes utilisateurs (admin)" },
  { id: "users:update", module: "Utilisateurs", label: "Modifier des comptes utilisateurs (admin)" },
  { id: "users:assignRole", module: "Utilisateurs", label: "Attribuer / changer le rôle d'un utilisateur (admin)" },
  { id: "users:setActive", module: "Utilisateurs", label: "Activer / désactiver un compte (admin)" },
  { id: "accessControl:read", module: "Utilisateurs", label: "Consulter la matrice rôles × permissions (admin)" },
  // Module 2 — Gestion des sujets de PFE
  { id: "subjects:readCatalog", module: "Sujets de PFE", label: "Consulter le catalogue des sujets publiés" },
  { id: "subjects:create", module: "Sujets de PFE", label: "Proposer un nouveau sujet" },
  { id: "subjects:updateOwn", module: "Sujets de PFE", label: "Modifier ses propres propositions de sujets" },
  { id: "subjects:deleteOwn", module: "Sujets de PFE", label: "Supprimer ses propres propositions de sujets" },
  { id: "subjects:validate", module: "Sujets de PFE", label: "Accepter / rejeter une proposition de sujet (admin)" },
  { id: "subjects:publish", module: "Sujets de PFE", label: "Publier un sujet au catalogue (admin)" },
  // Module 3 — Équipes et affectations
  { id: "teams:create", module: "Équipes et affectations", label: "Créer une équipe (binôme)" },
  { id: "teams:invite", module: "Équipes et affectations", label: "Inviter un étudiant dans son équipe" },
  { id: "applications:create", module: "Équipes et affectations", label: "Candidater à un sujet" },
  { id: "applications:readOwn", module: "Équipes et affectations", label: "Suivre ses propres candidatures" },
  { id: "applications:reviewOwnSubject", module: "Équipes et affectations", label: "Examiner les candidatures à ses propres sujets" },
  { id: "assignments:manage", module: "Équipes et affectations", label: "Attribuer sujets et encadrants, gérer les conflits (admin)" },
  // Module 4 — Suivi et encadrement des PFE
  { id: "projects:readAll", module: "Suivi des PFE", label: "Consulter tous les projets de PFE (admin)" },
  { id: "projects:readOwn", module: "Suivi des PFE", label: "Consulter le PFE de son équipe" },
  { id: "projects:readSupervised", module: "Suivi des PFE", label: "Consulter les PFE dont on est encadrant" },
  { id: "progress:updateOwn", module: "Suivi des PFE", label: "Mettre à jour l'avancement de son PFE" },
  { id: "milestones:manageSupervised", module: "Suivi des PFE", label: "Définir les jalons et échéances des PFE encadrés" },
  { id: "documents:uploadOwn", module: "Suivi des PFE", label: "Déposer des livrables intermédiaires (son PFE)" },
  { id: "documents:reviewSupervised", module: "Suivi des PFE", label: "Valider ou demander la révision des livrables encadrés" },
  { id: "meetings:requestOwn", module: "Suivi des PFE", label: "Demander un rendez-vous avec son encadrant" },
  { id: "meetings:manageSupervised", module: "Suivi des PFE", label: "Accepter ou refuser les demandes de rendez-vous (encadrant)" },
  { id: "comments:createSupervised", module: "Suivi des PFE", label: "Publier des commentaires et retours sur les PFE encadrés" },
  { id: "comments:addressOwn", module: "Suivi des PFE", label: "Marquer les retours de l'encadrant comme pris en compte" },
  // Module 5 — Gestion des soutenances
  { id: "defenses:submitFinalOwn", module: "Soutenances", label: "Déposer le dossier final de soutenance (son PFE)" },
  { id: "defenses:manage", module: "Soutenances", label: "Planifier dates, salles et jurys (admin)" },
  { id: "defenses:evaluate", module: "Soutenances", label: "Évaluer un dossier de soutenance (jury)" },
  { id: "defenses:publishResults", module: "Soutenances", label: "Publier les résultats des soutenances (admin)" },
  // Module 6 — Communication et pilotage
  { id: "notifications:readOwn", module: "Communication et pilotage", label: "Consulter ses notifications" },
  { id: "dashboard:readAll", module: "Communication et pilotage", label: "Voir le tableau de bord global (admin)" },
  { id: "statistics:read", module: "Communication et pilotage", label: "Voir les statistiques globales (admin)" },
  { id: "statistics:readSupervised", module: "Communication et pilotage", label: "Voir les statistiques de ses PFE encadrés" },
  { id: "exports:generate", module: "Communication et pilotage", label: "Exporter listes et résultats autorisés (admin)" },
] as const satisfies readonly PermissionDef[];

export type Permission = (typeof PERMISSIONS)[number]["id"];

export const PERMISSION_LABELS: Record<Permission, string> = Object.fromEntries(
  PERMISSIONS.map((p) => [p.id, p.label]),
) as Record<Permission, string>;

/**
 * The RBAC matrix. Deliberate boundaries:
 * - `student` gets no `users:*`/`accessControl:*` permission and no
 *   validation/assignment/statistics permission (no admin functionality).
 * - `teacher`/`supervisor` may only act on their *own* subjects
 *   (`*:Own` / `*OwnSubject`) and, for supervisors, on projects they are
 *   assigned to (`*Supervised`) — the ownership helpers below enforce the
 *   "own / assigned" part on top of this role permission.
 * - `responsable` (PFE Manager) holds every administrative permission.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  student: [
    "profile:readOwn",
    "profile:updateOwn",
    "subjects:readCatalog",
    "teams:create",
    "teams:invite",
    "applications:create",
    "applications:readOwn",
    "projects:readOwn",
    "progress:updateOwn",
    "documents:uploadOwn",
    "meetings:requestOwn",
    "comments:addressOwn",
    "defenses:submitFinalOwn",
    "notifications:readOwn",
  ],
  teacher: [
    "profile:readOwn",
    "profile:updateOwn",
    "subjects:readCatalog",
    "subjects:create",
    "subjects:updateOwn",
    "subjects:deleteOwn",
    "applications:reviewOwnSubject",
    "defenses:evaluate",
    "notifications:readOwn",
  ],
  supervisor: [
    "profile:readOwn",
    "profile:updateOwn",
    "subjects:readCatalog",
    "subjects:create",
    "subjects:updateOwn",
    "subjects:deleteOwn",
    "applications:reviewOwnSubject",
    "projects:readSupervised",
    "milestones:manageSupervised",
    "documents:reviewSupervised",
    "meetings:manageSupervised",
    "comments:createSupervised",
    "defenses:evaluate",
    "statistics:readSupervised",
    "notifications:readOwn",
  ],
  responsable: [
    "profile:readOwn",
    "profile:updateOwn",
    "users:read",
    "users:create",
    "users:update",
    "users:assignRole",
    "users:setActive",
    "accessControl:read",
    "subjects:readCatalog",
    "subjects:validate",
    "subjects:publish",
    "assignments:manage",
    "projects:readAll",
    "milestones:manageSupervised",
    "documents:reviewSupervised",
    "meetings:manageSupervised",
    "comments:createSupervised",
    "defenses:manage",
    "defenses:publishResults",
    "notifications:readOwn",
    "dashboard:readAll",
    "statistics:read",
    "exports:generate",
  ],
};

export function permissionsForRole(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Minimal shape of an authenticated user for the ownership helpers. */
export interface PermissionSubject {
  id: string;
  role: Role;
}

/**
 * Ownership rule on top of the role permission: a teacher/supervisor can
 * only manage subject proposals they own. Server functions for Module 2
 * must call this with the subject's `proposedBy` user id.
 */
export function canManageOwnSubject(
  user: PermissionSubject,
  subjectOwnerId: string,
): boolean {
  return (
    hasPermission(user.role, "subjects:updateOwn") && user.id === subjectOwnerId
  );
}

/**
 * Ownership rule for Module 4: a supervisor can only access PFE projects
 * they are assigned to (`supervisorId`), a student only projects whose
 * team they belong to, and the PFE manager (`projects:readAll`) any project.
 */
export function canAccessProject(
  user: PermissionSubject,
  project: { supervisorId: string | null; memberIds: readonly string[] },
): boolean {
  if (hasPermission(user.role, "projects:readAll")) return true;
  if (
    hasPermission(user.role, "projects:readSupervised") &&
    project.supervisorId === user.id
  ) {
    return true;
  }
  if (
    hasPermission(user.role, "projects:readOwn") &&
    project.memberIds.includes(user.id)
  ) {
    return true;
  }
  return false;
}

/**
 * Ownership rule for Module 4 supervisor actions (milestones, document
 * validation, meeting decisions, feedback): the assigned supervisor and the
 * PFE manager (global read) may act, no other teacher/supervisor.
 */
export function canSuperviseProject(
  user: PermissionSubject,
  project: { supervisorId: string | null },
): boolean {
  if (hasPermission(user.role, "projects:readAll")) return true;
  return (
    hasPermission(user.role, "projects:readSupervised") &&
    project.supervisorId === user.id
  );
}

/** Ownership rule for Module 4 student actions on their own team's project. */
export function isProjectMember(
  user: PermissionSubject,
  memberIds: readonly string[],
): boolean {
  return hasPermission(user.role, "projects:readOwn") && memberIds.includes(user.id);
}

export interface GraduationAccess {
  teamMemberIds: readonly string[];
  juryUserIds: readonly string[];
  supervisorId: string | null;
}

/**
 * Ownership rule for Module 5: the PFE manager sees all graduations, a student
 * only their team's, an assigned jury member only their assigned graduation,
 * and an assigned supervisor (with `projects:readSupervised`) their project's.
 */
export function canAccessGraduation(
  user: PermissionSubject,
  graduation: GraduationAccess,
): boolean {
  if (hasPermission(user.role, "defenses:manage")) return true;
  if (
    hasPermission(user.role, "defenses:submitFinalOwn") &&
    graduation.teamMemberIds.includes(user.id)
  ) {
    return true;
  }
  if (canEvaluateGraduation(user, graduation.juryUserIds)) return true;
  return (
    hasPermission(user.role, "projects:readSupervised") &&
    graduation.supervisorId === user.id
  );
}

/** Module 5 — jury evaluation is restricted to members assigned to that jury. */
export function canEvaluateGraduation(
  user: PermissionSubject,
  juryUserIds: readonly string[],
): boolean {
  return (
    hasPermission(user.role, "defenses:evaluate") && juryUserIds.includes(user.id)
  );
}
