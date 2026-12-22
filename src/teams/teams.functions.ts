import { createServerFn } from "@tanstack/react-start";
import type {
  InvitationMutationResult,
  StudentCandidateDTO,
  TeamDeletionResult,
  TeamMutationResult,
  TeamOverview,
} from "./team.constants";
import {
  cancelInvitationSchema,
  createTeamSchema,
  deleteTeamSchema,
  inviteStudentSchema,
  renameTeamSchema,
  respondInvitationSchema,
} from "./teams.schemas";

/**
 * Module 3 — server functions for team constitution (US7/US8).
 *
 * Each endpoint resolves the session user and re-checks the required RBAC
 * permission server-side, then delegates to the service layer (which also
 * enforces membership/ownership rules). Hiding UI buttons is never the
 * enforcement point.
 */

async function requireActor(permission: "teams:create" | "teams:invite") {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission(permission);
}

/** US7 — a student creates their binôme and becomes its leader. */
export const createTeamFn = createServerFn({ method: "POST" })
  .validator(createTeamSchema)
  .handler(async ({ data }): Promise<TeamMutationResult> => {
    const actor = await requireActor("teams:create");
    const { db } = await import("~/db/client");
    const { createTeam } = await import("./teams.service.server");
    return createTeam(db, actor, data);
  });

/** US7 — the team leader renames the team. */
export const renameTeamFn = createServerFn({ method: "POST" })
  .validator(renameTeamSchema)
  .handler(async ({ data }): Promise<TeamMutationResult> => {
    const actor = await requireActor("teams:create");
    const { db } = await import("~/db/client");
    const { renameTeam } = await import("./teams.service.server");
    return renameTeam(db, actor, data);
  });

/** US7 — the team leader deletes the team permanently. */
export const deleteTeamFn = createServerFn({ method: "POST" })
  .validator(deleteTeamSchema)
  .handler(async ({ data }): Promise<TeamDeletionResult> => {
    const actor = await requireActor("teams:create");
    const { db } = await import("~/db/client");
    const { deleteTeam } = await import("./teams.service.server");
    return deleteTeam(db, actor, data);
  });

/** US7/US8 — team, members, sent invitations and received invitations. */
export const getTeamOverviewFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<TeamOverview> => {
    const actor = await requireActor("teams:create");
    const { db } = await import("~/db/client");
    const { getTeamOverview } = await import("./teams.service.server");
    return getTeamOverview(db, actor);
  },
);

/** US7 — a team member invites another student to join the binôme. */
export const inviteStudentFn = createServerFn({ method: "POST" })
  .validator(inviteStudentSchema)
  .handler(async ({ data }): Promise<InvitationMutationResult> => {
    const actor = await requireActor("teams:invite");
    const { db } = await import("~/db/client");
    const { inviteStudent } = await import("./teams.service.server");
    return inviteStudent(db, actor, data);
  });

/** US8 — the invited student accepts or rejects the invitation. */
export const respondInvitationFn = createServerFn({ method: "POST" })
  .validator(respondInvitationSchema)
  .handler(async ({ data }): Promise<InvitationMutationResult> => {
    const actor = await requireActor("teams:invite");
    const { db } = await import("~/db/client");
    const { respondToInvitation } = await import("./teams.service.server");
    return respondToInvitation(db, actor, data);
  });

/** US7 — a team member withdraws a pending invitation. */
export const cancelInvitationFn = createServerFn({ method: "POST" })
  .validator(cancelInvitationSchema)
  .handler(async ({ data }): Promise<InvitationMutationResult> => {
    const actor = await requireActor("teams:invite");
    const { db } = await import("~/db/client");
    const { cancelInvitation } = await import("./teams.service.server");
    return cancelInvitation(db, actor, data);
  });

/** US7 — active student directory for the invitation picker. */
export const listStudentCandidatesFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<StudentCandidateDTO[]> => {
  const actor = await requireActor("teams:invite");
  const { db } = await import("~/db/client");
  const { listStudentCandidates } = await import("./teams.service.server");
  return listStudentCandidates(db, actor);
});
