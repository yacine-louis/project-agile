import {
  ALLOWED_FILE_EXTENSIONS,
  PROJECT_LIMITS,
  type DeliverableType,
  type DocumentReviewStatus,
  type MeetingStatus,
  type MilestoneStatus,
  type ProgressState,
} from "./project.constants";

/**
 * Module 4 — pure business rules (no DB / server imports).
 *
 * Dates are handled in UTC to avoid SSR/client timezone drift:
 * - milestone deadlines are calendar dates `YYYY-MM-DD` → end of that UTC day;
 * - meeting proposals are `YYYY-MM-DDTHH:mm` → UTC instants.
 */

export function parseDueDateEndOfUtcDay(dueDate: string): Date {
  return new Date(`${dueDate}T23:59:59.999Z`);
}

export function parseProposedAtUtc(proposedAt: string): Date {
  return new Date(`${proposedAt}:00.000Z`);
}

export function toDateInputUtc(date: Date): string {
  return date.toISOString().slice(0, 16);
}

export interface ProgressMilestone {
  status: MilestoneStatus;
  dueAt: Date;
}

export interface ProjectProgress {
  milestoneCount: number;
  completedMilestoneCount: number;
  overdueMilestoneCount: number;
  progressPercent: number;
  state: ProgressState;
  nextDeadline: string | null;
}

export function isMilestoneOverdue(
  milestone: ProgressMilestone,
  now: Date,
): boolean {
  return (
    milestone.status !== "completed" && milestone.dueAt.getTime() < now.getTime()
  );
}

/**
 * Derive a project's progress state from its milestones.
 * `completed` requires all milestones done; otherwise any overdue milestone
 * puts the project in `at_risk`.
 */
export function computeProgress(
  milestones: readonly ProgressMilestone[],
  now: Date = new Date(),
): ProjectProgress {
  const milestoneCount = milestones.length;
  const completedMilestoneCount = milestones.filter(
    (m) => m.status === "completed",
  ).length;
  const overdueMilestoneCount = milestones.filter((m) =>
    isMilestoneOverdue(m, now),
  ).length;
  const progressPercent =
    milestoneCount === 0
      ? 0
      : Math.round((completedMilestoneCount / milestoneCount) * 100);

  let state: ProgressState;
  if (milestoneCount === 0 || completedMilestoneCount === 0) {
    const started = milestones.some((m) => m.status !== "not_started");
    state = overdueMilestoneCount > 0 ? "at_risk" : started ? "in_progress" : "not_started";
  } else if (completedMilestoneCount === milestoneCount) {
    state = "completed";
  } else {
    state = overdueMilestoneCount > 0 ? "at_risk" : "in_progress";
  }

  const upcoming = milestones
    .filter((m) => m.status !== "completed")
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  const nextDeadline = upcoming[0]?.dueAt.toISOString() ?? null;

  return {
    milestoneCount,
    completedMilestoneCount,
    overdueMilestoneCount,
    progressPercent,
    state,
    nextDeadline,
  };
}

/** Strip directory components and unsafe characters from an uploaded name. */
export function sanitizeFileName(raw: string): string {
  const base = raw.replace(/\\/g, "/").split("/").pop() ?? "livrable";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .replace(/\s+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, PROJECT_LIMITS.fileNameMax);
  return cleaned.length > 0 ? cleaned : "livrable";
}

export function hasAllowedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ALLOWED_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Storage key relative to UPLOAD_DIR; no user input can escape the directory. */
export function documentStorageKey(
  projectId: string,
  documentId: string,
  fileName: string,
): string {
  const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeDoc = documentId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `${safeProject}/${safeDoc}-${sanitizeFileName(fileName)}`;
}

export function nextDocumentVersion(versions: readonly number[]): number {
  return versions.reduce((max, version) => Math.max(max, version), 0) + 1;
}

export interface DocumentUploadCheck {
  milestoneExists: boolean;
  milestoneBelongsToProject: boolean;
  fileName: string;
  fileSize: number;
  bytesLength: number;
}

export function checkDocumentUpload(
  input: DocumentUploadCheck,
): { ok: true } | { ok: false; error: string } {
  if (!hasAllowedExtension(input.fileName)) {
    return { ok: false, error: "Type de fichier non autorisé." };
  }
  if (input.fileSize !== input.bytesLength) {
    return {
      ok: false,
      error: "La taille déclarée du fichier ne correspond pas aux données reçues.",
    };
  }
  if (input.fileSize > PROJECT_LIMITS.fileMaxBytes) {
    return {
      ok: false,
      error: `Le fichier ne peut pas dépasser ${PROJECT_LIMITS.fileMaxBytes / (1024 * 1024)} Mo.`,
    };
  }
  if (!input.milestoneExists || !input.milestoneBelongsToProject) {
    return { ok: false, error: "Jalon introuvable pour ce projet." };
  }
  return { ok: true };
}

export function checkDocumentReview(
  status: DocumentReviewStatus,
  decision: "accepted" | "revision_requested",
  comment: string,
): { ok: true } | { ok: false; error: string } {
  if (status !== "pending") {
    return { ok: false, error: "Cette version de livrable a déjà été évaluée." };
  }
  if (decision === "revision_requested" && comment.trim().length === 0) {
    return {
      ok: false,
      error: "Un commentaire est requis pour demander une révision.",
    };
  }
  return { ok: true };
}

export function checkMeetingDecision(
  status: MeetingStatus,
): { ok: true } | { ok: false; error: string } {
  if (status !== "pending") {
    return {
      ok: false,
      error: "Cette demande de rendez-vous a déjà reçu une réponse.",
    };
  }
  return { ok: true };
}

export function checkMeetingCompletion(
  status: MeetingStatus,
): { ok: true } | { ok: false; error: string } {
  if (status !== "accepted") {
    return {
      ok: false,
      error: "Seul un rendez-vous confirmé peut être marqué comme terminé.",
    };
  }
  return { ok: true };
}

export function checkCommentAddressing(
  addressed: boolean,
  authorId: string,
  actorId: string,
): { ok: true } | { ok: false; error: string } {
  if (addressed) {
    return { ok: false, error: "Ce retour est déjà marqué comme pris en compte." };
  }
  if (authorId === actorId) {
    return {
      ok: false,
      error: "Vous ne pouvez pas marquer votre propre commentaire comme pris en compte.",
    };
  }
  return { ok: true };
}

export type { DeliverableType };
