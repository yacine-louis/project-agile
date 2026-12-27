/**
 * Module 6 — role-based dashboard DTOs (client-safe).
 *
 * The dashboard service returns only the slice relevant to the connected
 * role. Data is scoped by the existing Module 2–5 ownership rules so a role
 * never receives another role's / user's information.
 */

import type { ApplicationDTO } from "~/applications/application.constants";
import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { GraduationSummaryDTO } from "~/graduations/graduation.constants";
import type { ProjectSummaryDTO } from "~/projects/project.constants";
import type { SubjectProposalDTO } from "~/subjects/subject.constants";
import type { TeamDTO } from "~/teams/team.constants";

export interface DashboardSubjectStats {
  total: number;
  pending: number;
  accepted: number;
  rejected: number;
  published: number;
}

export interface DashboardProjectStats {
  total: number;
  notStarted: number;
  inProgress: number;
  atRisk: number;
  completed: number;
  overdueMilestones: number;
  pendingReviews: number;
  pendingMeetings: number;
  unaddressedComments: number;
  averageProgressPercent: number;
}

export interface DashboardAssignmentStats {
  total: number;
  awaitingSupervisor: number;
  active: number;
}

export interface DashboardDefenseStats {
  total: number;
  draft: number;
  submitted: number;
  correctionRequested: number;
  ready: number;
  scheduled: number;
  published: number;
}

export interface StudentDashboardDTO {
  role: "student";
  team: TeamDTO | null;
  pendingInvitationCount: number;
  assignment: AssignmentDTO | null;
  project: ProjectSummaryDTO | null;
  applications: ApplicationDTO[];
  graduation: GraduationSummaryDTO | null;
}

export interface TeacherDashboardDTO {
  role: "teacher";
  subjects: SubjectProposalDTO[];
  subjectStats: DashboardSubjectStats;
  applications: ApplicationDTO[];
  pendingApplicationCount: number;
  defenses: GraduationSummaryDTO[];
  defenseStats: DashboardDefenseStats;
}

export interface SupervisorDashboardDTO {
  role: "supervisor";
  subjects: SubjectProposalDTO[];
  subjectStats: DashboardSubjectStats;
  applications: ApplicationDTO[];
  pendingApplicationCount: number;
  projects: ProjectSummaryDTO[];
  projectStats: DashboardProjectStats;
  defenses: GraduationSummaryDTO[];
  defenseStats: DashboardDefenseStats;
}

export interface ManagerDashboardDTO {
  role: "responsable";
  assignments: AssignmentDTO[];
  assignmentStats: DashboardAssignmentStats;
  defenses: GraduationSummaryDTO[];
  defenseStats: DashboardDefenseStats;
  pendingSubjects: SubjectProposalDTO[];
}

export type RoleDashboardDTO =
  | StudentDashboardDTO
  | TeacherDashboardDTO
  | SupervisorDashboardDTO
  | ManagerDashboardDTO;
