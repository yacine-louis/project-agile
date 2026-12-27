import { describe, expect, it } from "vitest";
import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { GraduationSummaryDTO } from "~/graduations/graduation.constants";
import type { ProjectSummaryDTO } from "~/projects/project.constants";
import type { SubjectProposalDTO } from "~/subjects/subject.constants";
import type {
  ExportTable,
  StatisticsFilters,
} from "./statistics.constants";
import { EMPTY_STATISTICS_FILTERS } from "./statistics.constants";
import {
  buildExportFileName,
  escapeCsvCell,
  filterAssignments,
  filterDefenses,
  filterProjects,
  filterSubjects,
  serializeExportTable,
  summarizeAssignmentStatistics,
  summarizeSubjectStatistics,
  summarizeTeams,
} from "./statistics.logic";

function subject(
  overrides: Partial<SubjectProposalDTO>,
): SubjectProposalDTO {
  return {
    id: "subject",
    title: "Sujet",
    description: "",
    domain: "Informatique",
    specialization: "IA",
    keywords: [],
    supervisorName: "Encadrant",
    supervisionInfo: "",
    availablePlaces: 2,
    status: "accepted",
    published: true,
    proposedBy: "teacher",
    proposerName: "Teacher",
    proposerEmail: "teacher@univ.edu",
    validatedBy: null,
    validatorName: null,
    validatedAt: null,
    decisionComment: null,
    publishedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Module 6 — statistics pure logic", () => {
  it("summarizes subjects, places and breakdowns", () => {
    const stats = summarizeSubjectStatistics([
      subject({ domain: "Informatique", specialization: "IA", status: "accepted", published: true, availablePlaces: 2 }),
      subject({ domain: "Informatique", specialization: "Réseaux", status: "pending", published: false, availablePlaces: 1 }),
      subject({ domain: "Réseaux", specialization: "Sécurité", status: "rejected", published: false, availablePlaces: 3 }),
    ]);
    expect(stats).toMatchObject({
      total: 3,
      pending: 1,
      accepted: 1,
      rejected: 1,
      published: 1,
      totalPlaces: 6,
    });
    expect(stats.byDomain).toEqual([
      { label: "Informatique", count: 2 },
      { label: "Réseaux", count: 1 },
    ]);
    expect(stats.bySpecialization).toHaveLength(3);
  });

  it("summarizes teams and assignment workload", () => {
    expect(
      summarizeTeams(
        [
          { id: "t1", memberCount: 2, pendingInvitationCount: 0 },
          { id: "t2", memberCount: 2, pendingInvitationCount: 1 },
          { id: "t3", memberCount: 1, pendingInvitationCount: 2 },
        ],
        new Set(["t1", "t2"]),
      ),
    ).toEqual({
      total: 3,
      complete: 2,
      incomplete: 1,
      studentCount: 5,
      pendingInvitations: 3,
      assigned: 2,
      unassigned: 1,
    });

    const assignments = [
      { supervisorId: "s1", supervisorName: "Sara", status: "active" },
      { supervisorId: "s1", supervisorName: "Sara", status: "active" },
      { supervisorId: null, supervisorName: null, status: "awaiting_supervisor" },
    ] as AssignmentDTO[];
    expect(summarizeAssignmentStatistics(assignments)).toEqual({
      total: 3,
      awaitingSupervisor: 1,
      active: 2,
      supervisorWorkload: [
        { supervisorId: "s1", supervisorName: "Sara", count: 2, activeCount: 2 },
        {
          supervisorId: null,
          supervisorName: "Non affecté",
          count: 1,
          activeCount: 0,
        },
      ],
    });
  });

  it("filters subjects, assignments, projects and defenses", () => {
    const filters: StatisticsFilters = {
      domain: "Informatique",
      specialization: "IA",
      supervisorId: "s1",
      state: "at_risk",
    };
    expect(
      filterSubjects(
        [
          subject({ id: "a", domain: "Informatique", specialization: "IA" }),
          subject({ id: "b", domain: "Réseaux", specialization: "IA" }),
        ],
        filters,
      ).map((item) => item.id),
    ).toEqual(["a"]);

    expect(
      filterAssignments(
        [
          {
            id: "a1",
            subjectDomain: "Informatique",
            subjectSpecialization: "IA",
            supervisorId: "s1",
          },
          {
            id: "a2",
            subjectDomain: "Informatique",
            subjectSpecialization: "IA",
            supervisorId: "s2",
          },
        ] as AssignmentDTO[],
        filters,
      ).map((item) => item.id),
    ).toEqual(["a1"]);

    expect(
      filterProjects(
        [
          {
            id: "p1",
            subjectDomain: "Informatique",
            subjectSpecialization: "IA",
            supervisorId: "s1",
            state: "at_risk",
          },
          {
            id: "p2",
            subjectDomain: "Informatique",
            subjectSpecialization: "IA",
            supervisorId: "s1",
            state: "completed",
          },
        ] as ProjectSummaryDTO[],
        filters,
      ).map((item) => item.id),
    ).toEqual(["p1"]);

    const defenses = [
      { id: "d1", projectId: "a1" },
      { id: "d2", projectId: "a2" },
    ] as GraduationSummaryDTO[];
    expect(
      filterDefenses(
        defenses,
        filters,
        new Map([
          ["a1", { domain: "Informatique", specialization: "IA", supervisorId: "s1" }],
          ["a2", { domain: "Informatique", specialization: "IA", supervisorId: "s2" }],
        ]),
        new Map([
          ["a1", "at_risk"],
          ["a2", "completed"],
        ]),
      ).map((item) => item.id),
    ).toEqual(["d1"]);
    expect(
      filterSubjects([subject({})], EMPTY_STATISTICS_FILTERS),
    ).toHaveLength(1);
  });

  it("escapes CSV cells safely and serializes CSV/JSON exports", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('Nom, "test"')).toBe('"Nom, ""test"""');
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(12)).toBe("12");

    const table: ExportTable = {
      columns: [
        { key: "title", label: "Titre" },
        { key: "count", label: "Nombre" },
      ],
      rows: [
        { title: "Sujet, alpha", count: 2 },
        { title: "=danger", count: 1 },
      ],
    };
    const csv = serializeExportTable(table, "csv");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Titre,Nombre\r\n");
    expect(csv).toContain('"Sujet, alpha",2\r\n');
    expect(csv).toContain("'=danger,1\r\n");

    const json = serializeExportTable(table, "json");
    expect(JSON.parse(json)).toEqual([
      { title: "Sujet, alpha", count: 2 },
      { title: "=danger", count: 1 },
    ]);
    expect(
      buildExportFileName("results", "csv", new Date("2026-12-24T10:00:00Z")),
    ).toBe("pfe-results-2026-12-24.csv");
  });
});
