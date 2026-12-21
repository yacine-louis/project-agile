import * as v from "valibot";

/**
 * Module 3 — Équipes et affectations (team constitution).
 *
 * Client-safe: this module only holds the validation schemas and the view
 * types shared by the server functions and the UI. It imports nothing from
 * the server (no DB, no env), so both the route and the server function can
 * import it — the same schema validates the form in the browser and the
 * payload on the server.
 */

export const TEAM_NAME_MIN_LENGTH = 3;
export const TEAM_NAME_MAX_LENGTH = 100;

/**
 * Maximum number of students in a team.
 *
 * The spec describes team constitution as "création de binômes", so a team
 * is a pair: the leader + one other student. Change this single constant if
 * the rule ever becomes "up to N students".
 */
export const TEAM_MAX_MEMBERS = 2;

const teamNameSchema = v.pipe(
  v.string("Le nom de l'équipe est requis."),
  v.trim(),
  v.nonEmpty("Le nom de l'équipe est requis."),
  v.minLength(
    TEAM_NAME_MIN_LENGTH,
    `Le nom de l'équipe doit contenir au moins ${TEAM_NAME_MIN_LENGTH} caractères.`,
  ),
  v.maxLength(
    TEAM_NAME_MAX_LENGTH,
    `Le nom de l'équipe ne doit pas dépasser ${TEAM_NAME_MAX_LENGTH} caractères.`,
  ),
);

const idSchema = v.pipe(
  v.string("Identifiant manquant."),
  v.trim(),
  v.nonEmpty("Identifiant manquant."),
);

/** Payload accepted by `createTeamFn`. Strict: unknown keys are rejected. */
export const createTeamSchema = v.strictObject({
  name: teamNameSchema,
});

/** Payload accepted by `renameTeamFn` — same name rules as creation. */
export const renameTeamSchema = v.strictObject({
  name: teamNameSchema,
});

/** Payload accepted by `inviteStudentFn`. */
export const inviteStudentSchema = v.strictObject({
  userId: idSchema,
});

/** Payload accepted by `respondInvitationFn`. */
export const respondInvitationSchema = v.strictObject({
  invitationId: idSchema,
  accept: v.boolean("Réponse invalide."),
});

/** Payload accepted by `cancelInvitationFn`. */
export const cancelInvitationSchema = v.strictObject({
  invitationId: idSchema,
});

/** Payload accepted by `removeMemberFn`. */
export const removeMemberSchema = v.strictObject({
  userId: idSchema,
});

/** Payload accepted by `searchStudentsFn`. */
export const searchStudentsSchema = v.strictObject({
  query: v.pipe(
    v.string("Recherche invalide."),
    v.trim(),
    v.maxLength(100, "La recherche est trop longue."),
  ),
});

export type CreateTeamInput = v.InferOutput<typeof createTeamSchema>;
export type RenameTeamInput = v.InferOutput<typeof renameTeamSchema>;
export type InviteStudentInput = v.InferOutput<typeof inviteStudentSchema>;
export type RespondInvitationInput = v.InferOutput<typeof respondInvitationSchema>;
export type CancelInvitationInput = v.InferOutput<typeof cancelInvitationSchema>;
export type RemoveMemberInput = v.InferOutput<typeof removeMemberSchema>;
export type SearchStudentsInput = v.InferOutput<typeof searchStudentsSchema>;

/** A student as shown in the team members list (never includes credentials). */
export interface TeamMemberView {
  id: string;
  name: string;
  email: string;
  studentNumber: string | null;
  program: string | null;
  level: string | null;
  /** True for the team leader (the student who created the team). */
  isLeader: boolean;
  joinedAt: string;
}

/** A team with its leader and members, as returned by the Module 3 functions. */
export interface TeamView {
  id: string;
  name: string;
  leaderId: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  members: TeamMemberView[];
}

/** An invitation received by the connected student (pending only). */
export interface ReceivedInvitationView {
  id: string;
  teamId: string;
  teamName: string;
  leaderName: string;
  createdAt: string;
}

/** An invitation sent by the leader's team (pending only). */
export interface SentInvitationView {
  id: string;
  invitedUserId: string;
  invitedUserName: string;
  invitedUserEmail: string;
  createdAt: string;
}

/** A student that can be invited (active student not in a team yet). */
export interface StudentCandidate {
  id: string;
  name: string;
  email: string;
  studentNumber: string | null;
  program: string | null;
  level: string | null;
}
