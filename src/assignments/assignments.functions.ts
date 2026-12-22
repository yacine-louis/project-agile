import { createServerFn } from "@tanstack/react-start";
import type {
  AssignmentDTO,
  AssignmentMutationResult,
  SupervisorCandidateDTO,
} from "./assignment.constants";
import {
  assignSupervisorSchema,
  removeSupervisorSchema,
} from "./assignments.schemas";

/**
 * Module 3 — server functions for affectations (US11/US12).
 *
 * Each endpoint resolves the session user and re-checks the required RBAC
 * permission server-side, then delegates to the service layer (which also
 * enforces conflict rules).
 */

async function requireManager() {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission("assignments:manage");
}

/** US12 — every assignment with team, subject, supervisor and status. */
export const listAssignmentsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AssignmentDTO[]> => {
    const actor = await requireManager();
    const { db } = await import("~/db/client");
    const { listAssignments } = await import("./assignments.service.server");
    return listAssignments(db, actor);
  },
);

/** US12 — active teacher/supervisor accounts available for assignment. */
export const listSupervisorCandidatesFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<SupervisorCandidateDTO[]> => {
  const actor = await requireManager();
  const { db } = await import("~/db/client");
  const { listSupervisorCandidates } = await import(
    "./assignments.service.server"
  );
  return listSupervisorCandidates(db, actor);
});

/** US12 — assign a supervisor to an assignment. */
export const assignSupervisorFn = createServerFn({ method: "POST" })
  .validator(assignSupervisorSchema)
  .handler(async ({ data }): Promise<AssignmentMutationResult> => {
    const actor = await requireManager();
    const { db } = await import("~/db/client");
    const { assignSupervisor } = await import("./assignments.service.server");
    return assignSupervisor(db, actor, data);
  });

/** US12 — remove the current supervisor (to resolve a conflict). */
export const removeSupervisorFn = createServerFn({ method: "POST" })
  .validator(removeSupervisorSchema)
  .handler(async ({ data }): Promise<AssignmentMutationResult> => {
    const actor = await requireManager();
    const { db } = await import("~/db/client");
    const { removeSupervisor } = await import("./assignments.service.server");
    return removeSupervisor(db, actor, data);
  });

/** US10 — the student's own team assignment (subject + supervisor + status). */
export const getOwnAssignmentFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AssignmentDTO | null> => {
    const { requirePermission } = await import("~/auth/authorize.server");
    const actor = await requirePermission("applications:readOwn");
    const { db } = await import("~/db/client");
    const { getOwnAssignment } = await import("./assignments.service.server");
    return getOwnAssignment(db, actor);
  },
);
