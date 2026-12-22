import * as v from "valibot";
import { TEAM_LIMITS } from "./team.constants";

/**
 * Module 3 — team validation schemas.
 *
 * Strict objects: server-managed fields (membership, invitation status,
 * leader, timestamps, ...) are rejected if a client tries to smuggle them
 * into a request.
 */

const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Identifiant manquant."),
);

const teamNameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(
    TEAM_LIMITS.nameMin,
    `Le nom de l'équipe doit contenir au moins ${TEAM_LIMITS.nameMin} caractères.`,
  ),
  v.maxLength(
    TEAM_LIMITS.nameMax,
    `Le nom de l'équipe ne peut pas dépasser ${TEAM_LIMITS.nameMax} caractères.`,
  ),
);

export const createTeamSchema = v.strictObject({
  name: teamNameSchema,
});

/** US7 — the team leader renames the team. */
export const renameTeamSchema = v.strictObject({
  teamId: idSchema,
  name: teamNameSchema,
});

/** US7 — the team leader deletes the team permanently. */
export const deleteTeamSchema = v.strictObject({
  teamId: idSchema,
});

export const inviteStudentSchema = v.strictObject({
  teamId: idSchema,
  inviteeId: idSchema,
});

export const respondInvitationSchema = v.strictObject({
  invitationId: idSchema,
  decision: v.picklist(
    ["accepted", "rejected"],
    "La décision doit être « accepted » ou « rejected ».",
  ),
});

export const cancelInvitationSchema = v.strictObject({
  invitationId: idSchema,
});

export type CreateTeamInput = v.InferOutput<typeof createTeamSchema>;
export type RenameTeamInput = v.InferOutput<typeof renameTeamSchema>;
export type DeleteTeamInput = v.InferOutput<typeof deleteTeamSchema>;
export type InviteStudentInput = v.InferOutput<typeof inviteStudentSchema>;
export type RespondInvitationInput = v.InferOutput<
  typeof respondInvitationSchema
>;
export type CancelInvitationInput = v.InferOutput<
  typeof cancelInvitationSchema
>;
