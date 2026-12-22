/**
 * Module 3 — Équipes et affectations (client-safe constants & DTOs).
 *
 * Pure types/constants shared by server functions, routes and components.
 * No server/db imports here so it is safe to bundle into the client.
 */

/** A PFE team is a binôme: one leader plus one partner. */
export const TEAM_MAX_MEMBERS = 2;

export const TEAM_MEMBER_ROLES = ["leader", "member"] as const;

export type TeamMemberRole = (typeof TEAM_MEMBER_ROLES)[number];

export const TEAM_MEMBER_ROLE_LABELS: Record<TeamMemberRole, string> = {
  leader: "Chef d'équipe",
  member: "Membre",
};

export const TEAM_INVITATION_STATUSES = [
  "pending",
  "accepted",
  "rejected",
  "cancelled",
] as const;

export type TeamInvitationStatus = (typeof TEAM_INVITATION_STATUSES)[number];

export const TEAM_INVITATION_STATUS_LABELS: Record<
  TeamInvitationStatus,
  string
> = {
  pending: "En attente",
  accepted: "Acceptée",
  rejected: "Refusée",
  cancelled: "Annulée",
};

export const TEAM_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  messageMax: 300,
} as const;

export interface TeamMemberDTO {
  userId: string;
  name: string;
  email: string;
  studentNumber: string | null;
  program: string | null;
  level: string | null;
  role: TeamMemberRole;
  joinedAt: string;
}

/** A team as consulted by its own members and by the PFE manager. */
export interface TeamDTO {
  id: string;
  name: string;
  leaderId: string;
  leaderName: string;
  createdAt: string;
  members: TeamMemberDTO[];
  memberCount: number;
  maxMembers: number;
  /** `true` when the binôme is complete (2 members) and can apply. */
  isComplete: boolean;
}

export interface TeamInvitationDTO {
  id: string;
  teamId: string;
  teamName: string;
  inviterId: string;
  inviterName: string;
  inviteeId: string;
  inviteeName: string;
  inviteeEmail: string;
  status: TeamInvitationStatus;
  createdAt: string;
  respondedAt: string | null;
}

/** Everything a student needs on the "Mon équipe" page. */
export interface TeamOverview {
  team: TeamDTO | null;
  /** Invitations sent by the student's team (history included). */
  sentInvitations: TeamInvitationDTO[];
  /** Invitations the student received from other teams. */
  receivedInvitations: TeamInvitationDTO[];
}

/** Minimal student directory entry used by the invitation picker. */
export interface StudentCandidateDTO {
  id: string;
  name: string;
  email: string;
  studentNumber: string | null;
  program: string | null;
  level: string | null;
}

export type TeamMutationResult =
  | { ok: true; team: TeamDTO }
  | { ok: false; error: string };

export type TeamDeletionResult =
  | { ok: true; teamId: string }
  | { ok: false; error: string };

export type InvitationMutationResult =
  | { ok: true; invitation: TeamInvitationDTO }
  | { ok: false; error: string };
