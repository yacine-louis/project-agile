import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { GraduationSummaryDTO } from "~/graduations/graduation.constants";
import type { ProjectSummaryDTO } from "~/projects/project.constants";
import type { SubjectProposalDTO } from "~/subjects/subject.constants";
import type {
  DashboardAssignmentStats,
  DashboardDefenseStats,
  DashboardProjectStats,
  DashboardSubjectStats,
} from "./dashboard.constants";

/** Pure aggregation helpers used by the role dashboard cards. */

export function summarizeSubjects(
  subjects: readonly SubjectProposalDTO[],
): DashboardSubjectStats {
  const stats: DashboardSubjectStats = {
    total: subjects.length,
    pending: 0,
    accepted: 0,
    rejected: 0,
    published: 0,
  };
  for (const subject of subjects) {
    stats[subject.status] += 1;
    if (subject.published) stats.published += 1;
  }
  return stats;
}

export function summarizeProjects(
  projects: readonly ProjectSummaryDTO[],
): DashboardProjectStats {
  const stats: DashboardProjectStats = {
    total: projects.length,
    notStarted: 0,
    inProgress: 0,
    atRisk: 0,
    completed: 0,
    overdueMilestones: 0,
    pendingReviews: 0,
    pendingMeetings: 0,
    unaddressedComments: 0,
    averageProgressPercent: 0,
  };
  let progressTotal = 0;
  for (const project of projects) {
    if (project.state === "not_started") stats.notStarted += 1;
    else if (project.state === "in_progress") stats.inProgress += 1;
    else if (project.state === "at_risk") stats.atRisk += 1;
    else stats.completed += 1;
    stats.overdueMilestones += project.overdueMilestoneCount;
    stats.pendingReviews += project.pendingReviewCount;
    stats.pendingMeetings += project.pendingMeetingCount;
    stats.unaddressedComments += project.unaddressedCommentCount;
    progressTotal += project.progressPercent;
  }
  stats.averageProgressPercent =
    projects.length > 0 ? Math.round(progressTotal / projects.length) : 0;
  return stats;
}

export function summarizeAssignments(
  assignments: readonly AssignmentDTO[],
): DashboardAssignmentStats {
  return {
    total: assignments.length,
    awaitingSupervisor: assignments.filter(
      (assignment) => assignment.status === "awaiting_supervisor",
    ).length,
    active: assignments.filter((assignment) => assignment.status === "active")
      .length,
  };
}

export function summarizeDefenses(
  defenses: readonly GraduationSummaryDTO[],
): DashboardDefenseStats {
  const stats: DashboardDefenseStats = {
    total: defenses.length,
    draft: 0,
    submitted: 0,
    correctionRequested: 0,
    ready: 0,
    scheduled: 0,
    published: 0,
  };
  for (const defense of defenses) {
    if (defense.status === "correction_requested") {
      stats.correctionRequested += 1;
    } else {
      stats[defense.status] += 1;
    }
  }
  return stats;
}

/** Scheduled defenses sorted chronologically (soonest first). */
export function upcomingDefenses(
  defenses: readonly GraduationSummaryDTO[],
): GraduationSummaryDTO[] {
  return defenses
    .filter((defense) => defense.status === "scheduled" && defense.scheduledAt)
    .sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
}
