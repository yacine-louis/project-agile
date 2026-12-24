/**
 * Module 5 — Gestion des soutenances de fin d'études (client-safe constants & DTOs).
 *
 * Une « graduation » correspond au processus de soutenance d'un PFE : le
 * `projectId` est l'identifiant de l'affectation (Module 3), les documents
 * finaux sont des versions acceptées du Module 4, et les jurys / évaluations
 * complètent le cycle jusqu'à la publication des résultats.
 */

import type { Role } from "~/auth/roles";
import type {
  DeliverableType,
  DocumentReviewStatus,
  ProjectMemberDTO,
} from "~/projects/project.constants";

export const GRADUATION_STATUSES = [
  "draft",
  "submitted",
  "correction_requested",
  "ready",
  "scheduled",
  "published",
] as const;
export type GraduationStatus = (typeof GRADUATION_STATUSES)[number];

export const GRADUATION_STATUS_LABELS: Record<GraduationStatus, string> = {
  draft: "Dossier non déposé",
  submitted: "Dossier soumis",
  correction_requested: "Correction demandée",
  ready: "Dossier vérifié",
  scheduled: "Soutenance planifiée",
  published: "Résultats publiés",
};

export const JURY_ROLES = ["president", "examiner", "supervisor"] as const;
export type JuryRole = (typeof JURY_ROLES)[number];

export const JURY_ROLE_LABELS: Record<JuryRole, string> = {
  president: "Président du jury",
  examiner: "Examinateur",
  supervisor: "Encadrant",
};

export const GRADUATION_RESULTS = ["admitted", "rejected"] as const;
export type GraduationResult = (typeof GRADUATION_RESULTS)[number];

export const GRADUATION_RESULT_LABELS: Record<GraduationResult, string> = {
  admitted: "Admis",
  rejected: "Ajourné",
};

export const GRADUATION_LIMITS = {
  minScore: 0,
  maxScore: 20,
  admissionThreshold: 10,
  minDurationMinutes: 15,
  maxDurationMinutes: 240,
  defaultDurationMinutes: 60,
  minJuryMembers: 3,
  roomMax: 120,
  notesMax: 1000,
  urlMax: 500,
  commentMax: 1000,
  appreciationMax: 1000,
  deliberationMax: 2000,
} as const;

export interface GraduationJuryMemberDTO {
  id: string;
  graduationId: string;
  userId: string;
  name: string;
  email: string;
  role: JuryRole;
}

/** Active non-student account eligible to sit on a graduation jury. */
export interface GraduationJuryCandidateDTO {
  id: string;
  name: string;
  email: string;
  role: Exclude<Role, "student">;
}

export interface GraduationEvaluationDTO {
  id: string;
  graduationId: string;
  juryMemberId: string;
  userId: string;
  name: string;
  role: JuryRole;
  score: number;
  appreciation: string;
  submittedAt: string;
  updatedAt: string;
}

export interface GraduationDossierDTO {
  reportDocumentId: string | null;
  reportDocumentLabel: string | null;
  presentationDocumentId: string | null;
  presentationDocumentLabel: string | null;
  repositoryUrl: string | null;
  jiraBoardUrl: string | null;
  notes: string;
  submittedBy: string | null;
  submittedByName: string | null;
  submittedAt: string | null;
  verifiedBy: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  correctionComment: string | null;
}

export interface GraduationCandidateDocumentDTO {
  id: string;
  deliverableType: DeliverableType;
  title: string;
  version: number;
  fileName: string;
  fileSize: number;
  reviewStatus: DocumentReviewStatus;
  createdAt: string;
}

export interface GraduationSummaryDTO {
  id: string;
  projectId: string;
  teamId: string;
  teamName: string;
  members: ProjectMemberDTO[];
  subjectTitle: string;
  supervisorId: string | null;
  supervisorName: string | null;
  status: GraduationStatus;
  submittedAt: string | null;
  verifiedAt: string | null;
  scheduledAt: string | null;
  durationMinutes: number;
  room: string | null;
  juryCount: number;
  evaluationCount: number;
  /** Published-only fields: null until results are published. */
  publishedAt: string | null;
  averageScore: number | null;
  result: GraduationResult | null;
}

export interface GraduationCapabilities {
  canSubmitDossier: boolean;
  canVerifyDossier: boolean;
  canSchedule: boolean;
  canEvaluate: boolean;
  canPublishResults: boolean;
}

export interface GraduationDetailDTO {
  summary: GraduationSummaryDTO;
  capabilities: GraduationCapabilities;
  dossier: GraduationDossierDTO;
  candidateDocuments: GraduationCandidateDocumentDTO[];
  jury: GraduationJuryMemberDTO[];
  /** Eligible jury members, visible only to the PFE manager. */
  juryCandidates: GraduationJuryCandidateDTO[];
  /** Individual scores are visible to the manager and to their author (jury). */
  evaluations: GraduationEvaluationDTO[];
  /** Deliberation is visible only once results are published. */
  deliberation: string | null;
  publishedByName: string | null;
}

export type GraduationMutationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
