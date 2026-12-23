import {
  PERMISSION_LABELS,
  canAccessGraduation,
  canAccessProject,
  canEvaluateGraduation,
  canManageOwnSubject,
  canSuperviseProject,
  hasPermission,
  isProjectMember,
  type GraduationAccess,
  type Permission,
  type PermissionSubject,
} from "./permissions";
import type { PublicUser, Role } from "./roles";

/**
 * Server-side authorization (Module 1). Server-only: imports the session
 * module, so it must never be bundled into client code.
 *
 * Every server function that touches protected data must call one of these
 * guards — route loaders / hidden buttons are only UX, never enforcement.
 * The role is re-read from the DB on each call (via the session), so a role
 * change or deactivation by the PFE manager takes effect immediately,
 * even mid-session.
 */

export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor(message = "Vous devez être connecté.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message: string) {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function assertPermission(user: PublicUser | null, permission: Permission): PublicUser {
  if (!user) throw new UnauthorizedError();
  if (!hasPermission(user.role, permission)) {
    throw new ForbiddenError(
      `Accès refusé : la permission « ${PERMISSION_LABELS[permission]} » est requise.`,
    );
  }
  return user;
}

export function assertRole(user: PublicUser | null, ...roles: Role[]): PublicUser {
  if (!user) throw new UnauthorizedError();
  if (!roles.includes(user.role)) {
    throw new ForbiddenError("Accès refusé pour votre rôle.");
  }
  return user;
}

/** Resolve the session user and require `permission`, or throw 401/403. */
export async function requirePermission(permission: Permission): Promise<PublicUser> {
  const { getSessionUser } = await import("./session.server");
  const user = await getSessionUser();
  return assertPermission(user, permission);
}

/** Teacher/supervisor editing someone else's subject proposal → 403. */
export function assertCanManageOwnSubject(
  user: PermissionSubject,
  subjectOwnerId: string,
): void {
  if (!canManageOwnSubject(user, subjectOwnerId)) {
    throw new ForbiddenError(
      "Vous ne pouvez gérer que vos propres propositions de sujets.",
    );
  }
}

/** Access to a PFE project the user is neither member, supervisor, nor manager of → 403. */
export function assertCanAccessProject(
  user: PermissionSubject,
  project: { supervisorId: string | null; memberIds: readonly string[] },
): void {
  if (!canAccessProject(user, project)) {
    throw new ForbiddenError(
      "Vous n'êtes pas autorisé à accéder à ce projet de fin d'études.",
    );
  }
}

/** Module 4 — only the assigned supervisor or the PFE manager may supervise. */
export function assertCanSuperviseProject(
  user: PermissionSubject,
  project: { supervisorId: string | null },
): void {
  if (!canSuperviseProject(user, project)) {
    throw new ForbiddenError(
      "Vous n'êtes pas l'encadrant de ce projet de fin d'études.",
    );
  }
}

/** Module 4 — only a member student team may act on their own project. */
export function assertIsProjectMember(
  user: PermissionSubject,
  memberIds: readonly string[],
): void {
  if (!isProjectMember(user, memberIds)) {
    throw new ForbiddenError(
      "Vous n'appartenez pas à l'équipe de ce projet de fin d'études.",
    );
  }
}

/** Module 5 — access to a graduation requires a role AND an ownership relation. */
export function assertCanAccessGraduation(
  user: PermissionSubject,
  graduation: GraduationAccess,
): void {
  if (!canAccessGraduation(user, graduation)) {
    throw new ForbiddenError(
      "Vous n'êtes pas autorisé à consulter cette graduation.",
    );
  }
}

/** Module 5 — only members of the assigned jury may evaluate a graduation. */
export function assertCanEvaluateGraduation(
  user: PermissionSubject,
  juryUserIds: readonly string[],
): void {
  if (!canEvaluateGraduation(user, juryUserIds)) {
    throw new ForbiddenError("Vous ne faites pas partie du jury de cette graduation.");
  }
}
