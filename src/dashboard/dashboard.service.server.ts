import {
  assertPermission,
  assertRole,
} from "~/auth/authorize.server";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  getOwnAssignment,
  listAssignments,
} from "~/assignments/assignments.service.server";
import {
  listApplicationsForReview,
  listOwnApplications,
} from "~/applications/applications.service.server";
import {
  listGraduations,
} from "~/graduations/graduations.service.server";
import { listProjects } from "~/projects/projects.service.server";
import {
  listOwnSubjects,
  listSubmittedSubjects,
} from "~/subjects/subjects.service.server";
import { getTeamOverview } from "~/teams/teams.service.server";
import type {
  ManagerDashboardDTO,
  StudentDashboardDTO,
  SupervisorDashboardDTO,
  TeacherDashboardDTO,
} from "./dashboard.constants";
import {
  summarizeAssignments,
  summarizeDefenses,
  summarizeProjects,
  summarizeSubjects,
} from "./dashboard.logic";

/**
 * Module 6 — role-based dashboards.
 *
 * Each getter re-validates the role AND its required permission, then
 * delegates to the existing Module 2–5 read services. Those services already
 * scope rows with the ownership rules (`canAccessProject`,
 * `canAccessGraduation`, own-subject applications, own-team applications),
 * so a dashboard can never expose data outside the user's permissions.
 */

export async function getStudentDashboard(
  db: DB,
  actor: PublicUser | null,
): Promise<StudentDashboardDTO> {
  const user = assertRole(actor, "student");
  assertPermission(user, "projects:readOwn");

  const teamOverview = await getTeamOverview(db, user);
  const assignment = await getOwnAssignment(db, user);
  const projects = await listProjects(db, user);
  const applications = await listOwnApplications(db, user);
  const graduations = await listGraduations(db, user);

  return {
    role: "student",
    team: teamOverview.team,
    pendingInvitationCount: teamOverview.receivedInvitations.filter(
      (invitation) => invitation.status === "pending",
    ).length,
    assignment,
    project: projects[0] ?? null,
    applications,
    graduation: graduations[0] ?? null,
  };
}

export async function getTeacherDashboard(
  db: DB,
  actor: PublicUser | null,
): Promise<TeacherDashboardDTO> {
  const user = assertRole(actor, "teacher");
  assertPermission(user, "subjects:updateOwn");

  const subjects = await listOwnSubjects(db, user);
  const applications = await listApplicationsForReview(db, user);
  const defenses = await listGraduations(db, user);

  return {
    role: "teacher",
    subjects,
    subjectStats: summarizeSubjects(subjects),
    applications,
    pendingApplicationCount: applications.filter(
      (application) => application.status === "pending",
    ).length,
    defenses,
    defenseStats: summarizeDefenses(defenses),
  };
}

export async function getSupervisorDashboard(
  db: DB,
  actor: PublicUser | null,
): Promise<SupervisorDashboardDTO> {
  const user = assertRole(actor, "supervisor");
  assertPermission(user, "subjects:updateOwn");
  assertPermission(user, "projects:readSupervised");

  const subjects = await listOwnSubjects(db, user);
  const applications = await listApplicationsForReview(db, user);
  const projects = await listProjects(db, user);
  const defenses = await listGraduations(db, user);

  return {
    role: "supervisor",
    subjects,
    subjectStats: summarizeSubjects(subjects),
    applications,
    pendingApplicationCount: applications.filter(
      (application) => application.status === "pending",
    ).length,
    projects,
    projectStats: summarizeProjects(projects),
    defenses,
    defenseStats: summarizeDefenses(defenses),
  };
}

export async function getManagerDashboard(
  db: DB,
  actor: PublicUser | null,
): Promise<ManagerDashboardDTO> {
  const user = assertRole(actor, "responsable");
  assertPermission(user, "dashboard:readAll");

  const assignments = await listAssignments(db, user);
  const defenses = await listGraduations(db, user);
  const allSubjects = await listSubmittedSubjects(db, user);
  const pendingSubjects = allSubjects.filter(
    (subject) => subject.status === "pending",
  );

  return {
    role: "responsable",
    assignments,
    assignmentStats: summarizeAssignments(assignments),
    defenses,
    defenseStats: summarizeDefenses(defenses),
    pendingSubjects,
  };
}
