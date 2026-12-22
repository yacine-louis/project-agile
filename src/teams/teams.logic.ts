import { TEAM_MAX_MEMBERS } from "./team.constants";

/**
 * Module 3 — pure business rules for team constitution.
 *
 * Kept free of DB/server imports so both the client UI (disabled states,
 * explanations) and the server functions/tests use the exact same rules.
 * The service layer is still the enforcement point.
 */

export type RuleCheck = { ok: true } | { ok: false; reason: string };

/** Canonical team name: trimmed, inner whitespace collapsed. */
export function normalizeTeamName(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

/** A binôme is complete once it holds `TEAM_MAX_MEMBERS` students. */
export function isTeamComplete(memberCount: number): boolean {
  return memberCount >= TEAM_MAX_MEMBERS;
}

export function teamHasRoom(memberCount: number): boolean {
  return memberCount < TEAM_MAX_MEMBERS;
}

export interface InvitationEligibilitySnapshot {
  memberCount: number;
  inviteeIsSelf: boolean;
  inviteeIsStudent: boolean;
  inviteeIsActive: boolean;
  /** The invitee already belongs to a team (any team). */
  inviteeHasTeam: boolean;
  /** The invitee already belongs to *this* team. */
  inviteeIsMember: boolean;
  /** A pending invitation already exists for this team + invitee. */
  pendingInvitationExists: boolean;
}

/**
 * Rules checked before a student can be invited to a team:
 * the team must still have a free place, the invitee must be an active
 * student who is not already in a team, and no duplicate pending
 * invitation may exist.
 */
export function checkInvitationEligibility(
  snapshot: InvitationEligibilitySnapshot,
): RuleCheck {
  if (snapshot.inviteeIsSelf) {
    return { ok: false, reason: "Vous ne pouvez pas vous inviter vous-même." };
  }
  if (!snapshot.inviteeIsStudent) {
    return {
      ok: false,
      reason: "Seul un compte étudiant peut rejoindre une équipe.",
    };
  }
  if (!snapshot.inviteeIsActive) {
    return {
      ok: false,
      reason: "Ce compte étudiant est désactivé et ne peut pas rejoindre une équipe.",
    };
  }
  if (snapshot.inviteeIsMember) {
    return {
      ok: false,
      reason: "Cet étudiant fait déjà partie de votre équipe.",
    };
  }
  if (snapshot.inviteeHasTeam) {
    return {
      ok: false,
      reason: "Cet étudiant fait déjà partie d'une autre équipe.",
    };
  }
  if (!teamHasRoom(snapshot.memberCount)) {
    return {
      ok: false,
      reason: `Votre équipe est complète (${TEAM_MAX_MEMBERS} membres maximum).`,
    };
  }
  if (snapshot.pendingInvitationExists) {
    return {
      ok: false,
      reason: "Une invitation est déjà en attente pour cet étudiant.",
    };
  }
  return { ok: true };
}

export interface InvitationResponseSnapshot {
  status: "pending" | "accepted" | "rejected" | "cancelled";
  inviteeHasTeam: boolean;
  teamMemberCount: number;
}

/** Rules checked when an invited student accepts or rejects an invitation. */
export function checkInvitationResponse(
  snapshot: InvitationResponseSnapshot,
): RuleCheck {
  if (snapshot.status !== "pending") {
    return {
      ok: false,
      reason: "Cette invitation a déjà été traitée.",
    };
  }
  if (snapshot.inviteeHasTeam) {
    return {
      ok: false,
      reason:
        "Vous faites déjà partie d'une équipe : quittez-la avant d'en rejoindre une autre.",
    };
  }
  if (!teamHasRoom(snapshot.teamMemberCount)) {
    return {
      ok: false,
      reason: `Cette équipe est complète (${TEAM_MAX_MEMBERS} membres maximum).`,
    };
  }
  return { ok: true };
}

export interface TeamDeletionSnapshot {
  /** The team already has an assignment (its PFE project is allocated). */
  hasAssignment: boolean;
  /** Title of the subject the team is assigned to, when known. */
  assignedSubjectTitle?: string | null;
}

/**
 * Rules checked before a team can be permanently deleted.
 *
 * A team that is already assigned to a subject cannot be deleted by a
 * student: the assignment is a commitment tracked by the PFE manager
 * (Module 3 — affectations) and deleting it would silently free a place
 * on the subject. The manager must handle that case.
 */
export function checkTeamDeletion(snapshot: TeamDeletionSnapshot): RuleCheck {
  if (snapshot.hasAssignment) {
    const subject = snapshot.assignedSubjectTitle
      ? ` au sujet « ${snapshot.assignedSubjectTitle} »`
      : "";
    return {
      ok: false,
      reason: `Cette équipe est déjà affectée${subject} : elle ne peut plus être supprimée. Contactez le responsable PFE.`,
    };
  }
  return { ok: true };
}

/** A team can only apply once it is a complete binôme. */
export function checkTeamEligibleForApplication(
  memberCount: number | null,
): RuleCheck {
  if (memberCount === null || memberCount === 0) {
    return {
      ok: false,
      reason: "Vous devez d'abord créer ou rejoindre une équipe.",
    };
  }
  if (!isTeamComplete(memberCount)) {
    return {
      ok: false,
      reason: `Votre équipe doit être complète (${TEAM_MAX_MEMBERS} membres) pour candidater à un sujet.`,
    };
  }
  return { ok: true };
}
