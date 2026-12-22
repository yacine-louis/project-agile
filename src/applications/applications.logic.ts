import type { SubjectStatus } from "~/subjects/subject.constants";
import { checkTeamEligibleForApplication } from "~/teams/teams.logic";
import type { ApplicationStatus } from "./application.constants";

/**
 * Module 3 — pure business rules for candidatures.
 *
 * Kept free of DB/server imports so both the client UI (disabled states,
 * explanations) and the server functions/tests use the exact same rules.
 * The service layer is still the enforcement point.
 */

export type RuleCheck = { ok: true } | { ok: false; reason: string };

/** Canonical application message: trimmed, inner whitespace collapsed. */
export function normalizeApplicationMessage(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

export interface ApplicationEligibilitySnapshot {
  /** Number of members of the applicant's team, or `null` if none. */
  teamMemberCount: number | null;
  /** The team already has an assignment (an accepted application). */
  teamHasAssignment: boolean;
  subjectExists: boolean;
  subjectStatus: SubjectStatus;
  subjectPublished: boolean;
  subjectAvailablePlaces: number;
  /** The team already applied to this exact subject (any status). */
  duplicateApplicationExists: boolean;
}

/**
 * Rules checked before a team submits an application:
 * the team must exist and be a complete binôme, must not already be
 * assigned to a subject, the subject must be a published, accepted
 * catalogue subject with places left, and the team may only apply once
 * per subject.
 */
export function checkApplicationEligibility(
  snapshot: ApplicationEligibilitySnapshot,
): RuleCheck {
  const teamCheck = checkTeamEligibleForApplication(snapshot.teamMemberCount);
  if (!teamCheck.ok) return teamCheck;

  if (snapshot.teamHasAssignment) {
    return {
      ok: false,
      reason:
        "Votre équipe a déjà un sujet affecté : elle ne peut plus candidater à d'autres sujets.",
    };
  }
  if (!snapshot.subjectExists) {
    return { ok: false, reason: "Sujet introuvable." };
  }
  if (snapshot.subjectStatus !== "accepted" || !snapshot.subjectPublished) {
    return {
      ok: false,
      reason: "Ce sujet n'est pas publié au catalogue des sujets disponibles.",
    };
  }
  if (snapshot.subjectAvailablePlaces <= 0) {
    return {
      ok: false,
      reason: "Ce sujet n'a plus de place disponible.",
    };
  }
  if (snapshot.duplicateApplicationExists) {
    return {
      ok: false,
      reason: "Votre équipe a déjà candidaté à ce sujet.",
    };
  }
  return { ok: true };
}

export interface ApplicationReviewSnapshot {
  decision: "accepted" | "rejected";
  status: ApplicationStatus;
  teamHasAssignment: boolean;
  subjectStatus: SubjectStatus;
  subjectPublished: boolean;
  subjectAvailablePlaces: number;
}

/**
 * Rules checked when the manager (or the subject owner) reviews a pending
 * application. Accepting allocates the subject to the team, so it also
 * guards against assignment conflicts: the team must not already have a
 * project and the subject must still be available.
 */
export function checkApplicationReview(
  snapshot: ApplicationReviewSnapshot,
): RuleCheck {
  if (snapshot.status !== "pending") {
    return {
      ok: false,
      reason: "Cette candidature a déjà été traitée.",
    };
  }
  if (snapshot.decision === "rejected") return { ok: true };

  if (snapshot.teamHasAssignment) {
    return {
      ok: false,
      reason:
        "Conflit : cette équipe est déjà affectée à un autre sujet. Rejetez cette candidature ou retirez d'abord l'affectation existante.",
    };
  }
  if (snapshot.subjectStatus !== "accepted" || !snapshot.subjectPublished) {
    return {
      ok: false,
      reason:
        "Conflit : ce sujet n'est plus publié au catalogue et ne peut pas être affecté.",
    };
  }
  if (snapshot.subjectAvailablePlaces <= 0) {
    return {
      ok: false,
      reason:
        "Conflit : ce sujet n'a plus de place disponible (toutes les places sont déjà affectées).",
    };
  }
  return { ok: true };
}
