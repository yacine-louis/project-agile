import { describe, expect, it } from "vitest";
import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { GraduationSummaryDTO } from "~/graduations/graduation.constants";
import type { ProjectSummaryDTO } from "~/projects/project.constants";
import type { SubjectProposalDTO } from "~/subjects/subject.constants";
import {
  summarizeAssignments,
  summarizeDefenses,
  summarizeProjects,
  summarizeSubjects,
  upcomingDefenses,
} from "./dashboard.logic";

function subject(status: SubjectProposalDTO["status"], published: boolean) {
  return { status, published } as SubjectProposalDTO;
}

function project(
  state: ProjectSummaryDTO["state"],
  progressPercent: number,
  overdueMilestoneCount = 0,
) {
  return {
    state,
    progressPercent,
    overdueMilestoneCount,
    pendingReviewCount: 1,
    pendingMeetingCount: 2,
    unaddressedCommentCount: 3,
  } as ProjectSummaryDTO;
}

function defense(
  status: GraduationSummaryDTO["status"],
  scheduledAt: string | null = null,
) {
  return { id: scheduledAt ?? status, status, scheduledAt } as GraduationSummaryDTO;
}

describe("Module 6 — dashboard aggregation logic", () => {
  it("summarizes subjects by validation status and publication", () => {
    expect(
      summarizeSubjects([
        subject("pending", false),
        subject("accepted", true),
        subject("accepted", false),
        subject("rejected", false),
      ]),
    ).toEqual({
      total: 4,
      pending: 1,
      accepted: 2,
      rejected: 1,
      published: 1,
    });
  });

  it("summarizes projects, counters and average progress", () => {
    expect(
      summarizeProjects([
        project("completed", 100, 0),
        project("at_risk", 25, 2),
      ]),
    ).toEqual({
      total: 2,
      notStarted: 0,
      inProgress: 0,
      atRisk: 1,
      completed: 1,
      overdueMilestones: 2,
      pendingReviews: 2,
      pendingMeetings: 4,
      unaddressedComments: 6,
      averageProgressPercent: 63,
    });
    expect(summarizeProjects([]).averageProgressPercent).toBe(0);
  });

  it("summarizes assignments awaiting a supervisor", () => {
    const assignments = [
      { status: "active" },
      { status: "awaiting_supervisor" },
      { status: "active" },
    ] as AssignmentDTO[];
    expect(summarizeAssignments(assignments)).toEqual({
      total: 3,
      awaitingSupervisor: 1,
      active: 2,
    });
  });

  it("summarizes defenses and orders upcoming ones chronologically", () => {
    const defenses = [
      defense("draft"),
      defense("submitted"),
      defense("correction_requested"),
      defense("ready"),
      defense("scheduled", "2027-06-20T09:00:00.000Z"),
      defense("scheduled", "2027-06-15T09:00:00.000Z"),
      defense("published"),
    ];
    expect(summarizeDefenses(defenses)).toEqual({
      total: 7,
      draft: 1,
      submitted: 1,
      correctionRequested: 1,
      ready: 1,
      scheduled: 2,
      published: 1,
    });
    expect(
      upcomingDefenses(defenses).map((item) => item.scheduledAt),
    ).toEqual(["2027-06-15T09:00:00.000Z", "2027-06-20T09:00:00.000Z"]);
  });
});
