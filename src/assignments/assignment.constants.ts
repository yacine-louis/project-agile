/**
 * Module 3 — Affectations (client-safe constants & DTOs).
 *
 * An assignment is created when the PFE manager accepts a team's
 * application: the subject is allocated to the team. The manager then
 * assigns a supervisor (encadrant) to the project.
 */

/**
 * `awaiting_supervisor`: the subject is allocated to the team but no
 * supervisor account has been assigned yet.
 * `active`: the project is fully assigned (subject + supervisor).
 */
export const ASSIGNMENT_STATUSES = ["awaiting_supervisor", "active"] as const;

export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  awaiting_supervisor: "Encadrant à affecter",
  active: "Affectation complète",
};

/** Roles that can be assigned as the supervisor of a PFE project. */
export const SUPERVISOR_ROLES = ["supervisor", "teacher"] as const;

export const ASSIGNMENT_LIMITS = {
  commentMax: 500,
} as const;

export interface AssignmentMemberDTO {
  userId: string;
  name: string;
  email: string;
  studentNumber: string | null;
}

export interface AssignmentDTO {
  id: string;
  teamId: string;
  teamName: string;
  members: AssignmentMemberDTO[];
  subjectId: string;
  subjectTitle: string;
  subjectDomain: string;
  subjectSpecialization: string;
  applicationId: string;
  supervisorId: string | null;
  supervisorName: string | null;
  supervisorEmail: string | null;
  status: AssignmentStatus;
  assignedBy: string;
  assignedByName: string;
  assignedAt: string;
  supervisorAssignedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Active teacher/supervisor account that can be assigned to a project. */
export interface SupervisorCandidateDTO {
  id: string;
  name: string;
  email: string;
  department: string | null;
  specialty: string | null;
}

export type AssignmentMutationResult =
  | { ok: true; assignment: AssignmentDTO }
  | { ok: false; error: string };
