/**
 * Module 3 — Candidatures (client-safe constants & DTOs).
 *
 * A candidature is submitted by a complete student team (binôme) for a
 * published PFE subject from the Module 2 catalogue. The PFE manager
 * accepts (which creates an assignment) or rejects it.
 */

export const APPLICATION_STATUSES = ["pending", "accepted", "rejected"] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  pending: "En attente",
  accepted: "Acceptée",
  rejected: "Rejetée",
};

export const APPLICATION_LIMITS = {
  messageMax: 500,
  commentMax: 500,
} as const;

export interface ApplicationTeamMemberDTO {
  userId: string;
  name: string;
  email: string;
  studentNumber: string | null;
}

export interface ApplicationDTO {
  id: string;
  teamId: string;
  teamName: string;
  teamMembers: ApplicationTeamMemberDTO[];
  subjectId: string;
  subjectTitle: string;
  subjectDomain: string;
  subjectSpecialization: string;
  subjectSupervisorName: string;
  subjectAvailablePlaces: number;
  submittedBy: string;
  submittedByName: string;
  status: ApplicationStatus;
  message: string;
  decisionBy: string | null;
  decisionByName: string | null;
  decisionAt: string | null;
  decisionComment: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ApplicationMutationResult =
  | { ok: true; application: ApplicationDTO }
  | { ok: false; error: string };
