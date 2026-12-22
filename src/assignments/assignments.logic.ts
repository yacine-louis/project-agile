import {
  SUPERVISOR_ROLES,
  type AssignmentStatus,
} from "./assignment.constants";

/**
 * Module 3 — pure business rules for affectations.
 *
 * Kept free of DB/server imports so both the client UI (disabled states,
 * explanations) and the server functions/tests use the exact same rules.
 * The service layer is still the enforcement point.
 */

export type RuleCheck = { ok: true } | { ok: false; reason: string };

/**
 * An assignment is `awaiting_supervisor` until a supervisor account is
 * attached, then `active`.
 */
export function deriveAssignmentStatus(
  supervisorId: string | null,
): AssignmentStatus {
  return supervisorId ? "active" : "awaiting_supervisor";
}

export function isSupervisorRole(role: string): boolean {
  return (SUPERVISOR_ROLES as readonly string[]).includes(role);
}

export interface SupervisorAssignmentSnapshot {
  assignmentExists: boolean;
  /** The assignment already has a supervisor attached. */
  currentSupervisorId: string | null;
  supervisorExists: boolean;
  supervisorIsActive: boolean;
  supervisorRole: string;
}

/**
 * Rules checked before assigning a supervisor to an assignment:
 * the assignment must exist and still be waiting for a supervisor, and the
 * target account must be an active teacher/supervisor. A project that
 * already has a supervisor is a conflict — the manager must explicitly
 * remove the current supervisor before assigning another one.
 */
export function checkSupervisorAssignment(
  snapshot: SupervisorAssignmentSnapshot,
): RuleCheck {
  if (!snapshot.assignmentExists) {
    return { ok: false, reason: "Affectation introuvable." };
  }
  if (snapshot.currentSupervisorId) {
    return {
      ok: false,
      reason:
        "Conflit : un encadrant est déjà affecté à ce projet. Retirez-le d'abord pour en affecter un autre.",
    };
  }
  if (!snapshot.supervisorExists) {
    return { ok: false, reason: "Encadrant introuvable." };
  }
  if (!snapshot.supervisorIsActive) {
    return {
      ok: false,
      reason:
        "Ce compte est désactivé et ne peut pas être affecté comme encadrant.",
    };
  }
  if (!isSupervisorRole(snapshot.supervisorRole)) {
    return {
      ok: false,
      reason:
        "Seul un compte enseignant ou encadrant peut être affecté comme encadrant.",
    };
  }
  return { ok: true };
}

/** A supervisor can only be removed when one is actually assigned. */
export function checkSupervisorRemoval(
  currentSupervisorId: string | null,
): RuleCheck {
  if (!currentSupervisorId) {
    return {
      ok: false,
      reason: "Aucun encadrant n'est actuellement affecté à ce projet.",
    };
  }
  return { ok: true };
}
