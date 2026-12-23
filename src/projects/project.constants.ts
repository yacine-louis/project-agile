/**
 * Module 4 — Suivi et encadrement des PFE (client-safe constants & DTOs).
 *
 * A "project" is an assignment whose subject and supervisor have been
 * allocated to a student team (Module 3). All Module 4 records reference the
 * assignment id as `projectId`, so Modules 1–3 stay the single source of truth
 * for users, teams, subjects and assignments.
 */

export const MILESTONE_STATUSES = [
  "not_started",
  "in_progress",
  "completed",
] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  not_started: "Non commencé",
  in_progress: "En cours",
  completed: "Terminé",
};

export const DELIVERABLE_TYPES = [
  "report",
  "technical",
  "presentation",
  "other",
] as const;
export type DeliverableType = (typeof DELIVERABLE_TYPES)[number];

export const DELIVERABLE_TYPE_LABELS: Record<DeliverableType, string> = {
  report: "Rapport",
  technical: "Document technique",
  presentation: "Support de présentation",
  other: "Autre livrable",
};

export const DOCUMENT_REVIEW_STATUSES = [
  "pending",
  "accepted",
  "revision_requested",
] as const;
export type DocumentReviewStatus = (typeof DOCUMENT_REVIEW_STATUSES)[number];

export const DOCUMENT_REVIEW_STATUS_LABELS: Record<
  DocumentReviewStatus,
  string
> = {
  pending: "En attente de retour",
  accepted: "Accepté",
  revision_requested: "Révision demandée",
};

export const MEETING_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "completed",
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const MEETING_STATUS_LABELS: Record<MeetingStatus, string> = {
  pending: "En attente de réponse",
  accepted: "Confirmé",
  declined: "Refusé",
  completed: "Terminé",
};

/** Derived state of a PFE project from its milestones and deadlines. */
export const PROGRESS_STATES = [
  "not_started",
  "in_progress",
  "completed",
  "at_risk",
] as const;
export type ProgressState = (typeof PROGRESS_STATES)[number];

export const PROGRESS_STATE_LABELS: Record<ProgressState, string> = {
  not_started: "Non démarré",
  in_progress: "En cours",
  completed: "Terminé",
  at_risk: "Échéance dépassée",
};

export const PROJECT_LIMITS = {
  titleMax: 150,
  descriptionMax: 1000,
  commentMax: 1000,
  agendaMax: 1000,
  locationMax: 150,
  fileNameMax: 180,
  fileMaxBytes: 5 * 1024 * 1024, // 5 MB per deliverable version
  maxMilestones: 30,
} as const;

/** Allowed deliverable extensions (case-insensitive) for security. */
export const ALLOWED_FILE_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".odt",
  ".md",
  ".txt",
  ".ppt",
  ".pptx",
  ".odp",
  ".zip",
  ".png",
  ".jpg",
  ".jpeg",
] as const;

export interface ProjectMemberDTO {
  userId: string;
  name: string;
  email: string;
  studentNumber: string | null;
}

export interface ProjectSummaryDTO {
  id: string;
  teamId: string;
  teamName: string;
  members: ProjectMemberDTO[];
  subjectId: string;
  subjectTitle: string;
  subjectDomain: string;
  subjectSpecialization: string;
  supervisorId: string | null;
  supervisorName: string | null;
  supervisorEmail: string | null;
  assignedAt: string;
  milestoneCount: number;
  completedMilestoneCount: number;
  overdueMilestoneCount: number;
  progressPercent: number;
  state: ProgressState;
  nextDeadline: string | null;
  pendingReviewCount: number;
  pendingMeetingCount: number;
  unaddressedCommentCount: number;
  updatedAt: string;
}

export interface MilestoneDTO {
  id: string;
  projectId: string;
  title: string;
  description: string;
  dueAt: string;
  status: MilestoneStatus;
  isOverdue: boolean;
  position: number;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDocumentDTO {
  id: string;
  projectId: string;
  milestoneId: string | null;
  milestoneTitle: string | null;
  deliverableType: DeliverableType;
  title: string;
  version: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
  reviewStatus: DocumentReviewStatus;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewComment: string | null;
}

export interface ProjectMeetingDTO {
  id: string;
  projectId: string;
  requestedBy: string;
  requestedByName: string;
  requestedAt: string;
  proposedAt: string;
  agenda: string;
  location: string;
  status: MeetingStatus;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  responseNote: string | null;
}

export interface ProjectCommentDTO {
  id: string;
  projectId: string;
  authorId: string;
  authorName: string;
  documentId: string | null;
  documentLabel: string | null;
  body: string;
  addressed: boolean;
  addressedById: string | null;
  addressedByName: string | null;
  addressedAt: string | null;
  createdAt: string;
}

export interface ProjectCapabilities {
  canUpdateProgress: boolean;
  canManageMilestones: boolean;
  canUploadDocuments: boolean;
  canReviewDocuments: boolean;
  canRequestMeeting: boolean;
  canManageMeetings: boolean;
  canComment: boolean;
  canAddressComments: boolean;
}

export interface ProjectDetailDTO {
  summary: ProjectSummaryDTO;
  capabilities: ProjectCapabilities;
  milestones: MilestoneDTO[];
  documents: ProjectDocumentDTO[];
  meetings: ProjectMeetingDTO[];
  comments: ProjectCommentDTO[];
}

export interface DownloadableDocumentDTO {
  fileName: string;
  mimeType: string;
  /** Base64-encoded file bytes (written to a Blob by the browser). */
  contentBase64: string;
}

export type ProjectMutationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
