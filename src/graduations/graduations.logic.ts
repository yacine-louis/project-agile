import type {
  DeliverableType,
  DocumentReviewStatus,
} from "~/projects/project.constants";
import {
  GRADUATION_LIMITS,
  type GraduationResult,
  type GraduationStatus,
  type JuryRole,
} from "./graduation.constants";

/**
 * Module 5 — pure graduation business rules (no DB / server imports).
 *
 * Dates follow the Module 4 UTC convention: `YYYY-MM-DDTHH:mm` inputs are
 * interpreted as UTC instants, slots are `[start, start + duration)` so two
 * back-to-back graduations in the same room do not conflict.
 */

export function parseGraduationAtUtc(value: string): Date {
  return new Date(`${value}:00.000Z`);
}

export interface TimeSlot {
  startMs: number;
  durationMinutes: number;
}

export function slotEndMs(slot: TimeSlot): number {
  return slot.startMs + slot.durationMinutes * 60_000;
}

/** Half-open intervals: adjacent slots are not overlapping. */
export function hasTimeOverlap(a: TimeSlot, b: TimeSlot): boolean {
  return a.startMs < slotEndMs(b) && b.startMs < slotEndMs(a);
}

export interface ScheduleConflictCandidate {
  id: string;
  assignmentId: string;
  /** Null for graduations not yet scheduled. */
  startMs: number | null;
  durationMinutes: number;
  room: string | null;
  juryUserIds: readonly string[];
  teamMemberIds: readonly string[];
}

export type GraduationConflict =
  | { kind: "room"; otherId: string; room: string }
  | { kind: "jury"; otherId: string; userId: string }
  | { kind: "team"; otherId: string };

/** Detect room, jury-member and student-team overlaps with other graduations. */
export function findScheduleConflicts(
  candidate: ScheduleConflictCandidate,
  others: readonly ScheduleConflictCandidate[],
): GraduationConflict[] {
  const conflicts: GraduationConflict[] = [];
  if (candidate.startMs === null || !Number.isFinite(candidate.startMs)) {
    return conflicts;
  }
  const candidateSlot: TimeSlot = {
    startMs: candidate.startMs,
    durationMinutes: candidate.durationMinutes,
  };
  const candidateRoom = normalizeRoom(candidate.room);

  for (const other of others) {
    if (other.id === candidate.id || other.assignmentId === candidate.assignmentId) {
      continue;
    }
    if (other.startMs === null || !Number.isFinite(other.startMs)) continue;
    if (!hasTimeOverlap(candidateSlot, {
      startMs: other.startMs,
      durationMinutes: other.durationMinutes,
    })) continue;

    const otherRoom = normalizeRoom(other.room);
    if (candidateRoom !== "" && candidateRoom === otherRoom) {
      conflicts.push({ kind: "room", otherId: other.id, room: otherRoom });
    }

    const otherJury = new Set(other.juryUserIds);
    for (const userId of candidate.juryUserIds) {
      if (otherJury.has(userId)) {
        conflicts.push({ kind: "jury", otherId: other.id, userId });
      }
    }

    const otherTeam = new Set(other.teamMemberIds);
    if (candidate.teamMemberIds.some((userId) => otherTeam.has(userId))) {
      conflicts.push({ kind: "team", otherId: other.id });
    }
  }
  return conflicts;
}

export function normalizeRoom(room: string | null | undefined): string {
  return (room ?? "")
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export interface DossierCandidateDocument {
  id: string;
  deliverableType: DeliverableType;
  reviewStatus: DocumentReviewStatus;
}

export interface FinalDossierCheckInput {
  supervisorAssigned: boolean;
  reportDocument: DossierCandidateDocument | null;
  presentationDocument: DossierCandidateDocument | null;
  /** Number of documents on the project still pending or requesting revision. */
  openReviewCount: number;
}

/** Final dossier requires accepted report + presentation and no open review. */
export function checkFinalDossier(
  input: FinalDossierCheckInput,
): { ok: true } | { ok: false; error: string } {
  if (!input.supervisorAssigned) {
    return {
      ok: false,
      error: "Aucun encadrant n'est affecté à ce projet de fin d'études.",
    };
  }
  if (input.reportDocument?.deliverableType !== "report") {
    return { ok: false, error: "Le document sélectionné n'est pas un rapport." };
  }
  if (input.reportDocument.reviewStatus !== "accepted") {
    return { ok: false, error: "Le rapport final accepté est requis." };
  }
  if (input.presentationDocument?.deliverableType !== "presentation") {
    return {
      ok: false,
      error: "Le document sélectionné n'est pas un support de présentation.",
    };
  }
  if (input.presentationDocument.reviewStatus !== "accepted") {
    return {
      ok: false,
      error: "Le support de présentation accepté est requis.",
    };
  }
  if (input.openReviewCount > 0) {
    return {
      ok: false,
      error:
        "Tous les livrables du projet doivent être validés avant le dépôt du dossier final.",
    };
  }
  return { ok: true };
}

export function checkDossierVerification(
  status: GraduationStatus,
  decision: "verified" | "correction_requested",
  comment: string,
): { ok: true } | { ok: false; error: string } {
  if (status !== "submitted" && status !== "correction_requested") {
    return {
      ok: false,
      error: "Aucun dossier final n'est en attente de vérification.",
    };
  }
  if (decision === "correction_requested" && comment.trim().length === 0) {
    return {
      ok: false,
      error: "Un commentaire est requis pour demander une correction du dossier.",
    };
  }
  return { ok: true };
}

export interface JuryCandidate {
  userId: string;
  role: JuryRole;
  isActive: boolean;
  isStudent: boolean;
}

/** President + assigned supervisor + at least one examiner, all distinct. */
export function checkJuryComposition(
  members: readonly JuryCandidate[],
  supervisorId: string | null,
): { ok: true } | { ok: false; error: string } {
  if (members.length < GRADUATION_LIMITS.minJuryMembers) {
    return {
      ok: false,
      error: `Le jury doit comporter au moins ${GRADUATION_LIMITS.minJuryMembers} membres.`,
    };
  }
  if (new Set(members.map((m) => m.userId)).size !== members.length) {
    return {
      ok: false,
      error: "Un même membre ne peut figurer qu'une seule fois dans le jury.",
    };
  }
  if (members.some((m) => !m.isActive || m.isStudent)) {
    return {
      ok: false,
      error:
        "Seuls des enseignants, encadrants ou responsables actifs peuvent siéger dans le jury.",
    };
  }
  const presidents = members.filter((m) => m.role === "president");
  const supervisors = members.filter((m) => m.role === "supervisor");
  const examiners = members.filter((m) => m.role === "examiner");
  if (presidents.length !== 1) {
    return { ok: false, error: "Le jury doit comporter exactement un président." };
  }
  if (supervisors.length !== 1) {
    return { ok: false, error: "Le jury doit comporter exactement un encadrant." };
  }
  if (examiners.length < 1) {
    return {
      ok: false,
      error: "Le jury doit comporter au moins un examinateur.",
    };
  }
  if (supervisorId === null || supervisors[0]?.userId !== supervisorId) {
    return {
      ok: false,
      error: "L'encadrant affecté au PFE doit figurer dans le jury en tant qu'encadrant.",
    };
  }
  return { ok: true };
}

export function checkScheduleSlot(
  scheduledAtMs: number,
  durationMinutes: number,
  room: string,
  nowMs: number = Date.now(),
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(scheduledAtMs) || scheduledAtMs <= nowMs) {
    return { ok: false, error: "La date de soutenance doit être dans le futur." };
  }
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < GRADUATION_LIMITS.minDurationMinutes ||
    durationMinutes > GRADUATION_LIMITS.maxDurationMinutes
  ) {
    return {
      ok: false,
      error: `La durée doit être comprise entre ${GRADUATION_LIMITS.minDurationMinutes} et ${GRADUATION_LIMITS.maxDurationMinutes} minutes.`,
    };
  }
  if (room.trim().length === 0) {
    return { ok: false, error: "La salle de soutenance est requise." };
  }
  if (room.trim().length > GRADUATION_LIMITS.roomMax) {
    return { ok: false, error: "Le nom de la salle est trop long." };
  }
  return { ok: true };
}

export function checkEvaluationSubmission(
  status: GraduationStatus,
  score: number,
  appreciation: string,
): { ok: true } | { ok: false; error: string } {
  if (status !== "scheduled") {
    return {
      ok: false,
      error: "Les évaluations ne peuvent être enregistrées qu'après la planification de la soutenance.",
    };
  }
  if (
    !Number.isFinite(score) ||
    score < GRADUATION_LIMITS.minScore ||
    score > GRADUATION_LIMITS.maxScore
  ) {
    return {
      ok: false,
      error: `La note doit être comprise entre ${GRADUATION_LIMITS.minScore} et ${GRADUATION_LIMITS.maxScore}.`,
    };
  }
  if (appreciation.trim().length === 0) {
    return { ok: false, error: "Une appréciation est requise." };
  }
  return { ok: true };
}

export function checkPublication(
  status: GraduationStatus,
  evaluationCount: number,
  juryCount: number,
  deliberation: string,
): { ok: true } | { ok: false; error: string } {
  if (status !== "scheduled") {
    return {
      ok: false,
      error: "Seule une soutenance planifiée peut donner lieu à une publication de résultats.",
    };
  }
  if (juryCount === 0 || evaluationCount < juryCount) {
    return {
      ok: false,
      error: "Tous les membres du jury doivent avoir déposé leur évaluation.",
    };
  }
  if (deliberation.trim().length === 0) {
    return {
      ok: false,
      error: "Une délibération est requise pour publier les résultats.",
    };
  }
  return { ok: true };
}

/** Average score on /20 and admission threshold (≥ 10/20). */
export function computeGraduationResult(
  scores: readonly number[],
  deliberation: string,
):
  | { ok: true; data: { averageScore: number; result: GraduationResult } }
  | { ok: false; error: string } {
  if (scores.length === 0) {
    return { ok: false, error: "Aucune évaluation de jury enregistrée." };
  }
  if (deliberation.trim().length === 0) {
    return { ok: false, error: "Une délibération est requise." };
  }
  if (scores.some((score) => !Number.isFinite(score))) {
    return { ok: false, error: "Note invalide." };
  }
  const averageScore =
    Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100) / 100;
  return {
    ok: true,
    data: {
      averageScore,
      result:
        averageScore >= GRADUATION_LIMITS.admissionThreshold
          ? "admitted"
          : "rejected",
    },
  };
}
