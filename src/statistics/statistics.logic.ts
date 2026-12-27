import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { GraduationSummaryDTO } from "~/graduations/graduation.constants";
import type { ProjectSummaryDTO } from "~/projects/project.constants";
import type { SubjectProposalDTO } from "~/subjects/subject.constants";
import {
  summarizeAssignments,
  summarizeDefenses,
  summarizeProjects,
} from "~/dashboard/dashboard.logic";
import type {
  BreakdownItem,
  ExportColumn,
  ExportFormat,
  ExportRow,
  ExportTable,
  StatisticsAssignmentStats,
  StatisticsFilters,
  StatisticsSubjectStats,
  StatisticsTeamStats,
  SupervisorWorkloadItem,
} from "./statistics.constants";

/** Pure helpers for Module 6 statistics filtering, aggregation and exports. */

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("fr-FR");
}

function matchesText(actual: string, expected: string): boolean {
  return !expected || normalize(actual) === normalize(expected);
}

export function isStatisticsFilterActive(
  filters: StatisticsFilters,
): boolean {
  return Boolean(
    filters.domain ||
      filters.specialization ||
      filters.supervisorId ||
      filters.state,
  );
}

export function filterSubjects(
  subjects: readonly SubjectProposalDTO[],
  filters: StatisticsFilters,
): SubjectProposalDTO[] {
  return subjects.filter(
    (subject) =>
      matchesText(subject.domain, filters.domain) &&
      matchesText(subject.specialization, filters.specialization),
  );
}

export function filterAssignments(
  assignments: readonly AssignmentDTO[],
  filters: StatisticsFilters,
): AssignmentDTO[] {
  return assignments.filter((assignment) => {
    if (!matchesText(assignment.subjectDomain, filters.domain)) return false;
    if (
      !matchesText(
        assignment.subjectSpecialization,
        filters.specialization,
      )
    ) {
      return false;
    }
    if (filters.supervisorId && assignment.supervisorId !== filters.supervisorId) {
      return false;
    }
    return true;
  });
}

export function filterProjects(
  projects: readonly ProjectSummaryDTO[],
  filters: StatisticsFilters,
): ProjectSummaryDTO[] {
  return projects.filter((project) => {
    if (!matchesText(project.subjectDomain, filters.domain)) return false;
    if (
      !matchesText(
        project.subjectSpecialization,
        filters.specialization,
      )
    ) {
      return false;
    }
    if (filters.supervisorId && project.supervisorId !== filters.supervisorId) {
      return false;
    }
    if (filters.state && project.state !== filters.state) return false;
    return true;
  });
}

export interface DefenseAssignmentMeta {
  domain: string;
  specialization: string;
  supervisorId: string | null;
}

export function filterDefenses(
  defenses: readonly GraduationSummaryDTO[],
  filters: StatisticsFilters,
  assignmentMetaById: ReadonlyMap<string, DefenseAssignmentMeta>,
  projectStateByAssignmentId: ReadonlyMap<string, string>,
): GraduationSummaryDTO[] {
  return defenses.filter((defense) => {
    const meta = assignmentMetaById.get(defense.projectId);
    if (filters.domain && (!meta || !matchesText(meta.domain, filters.domain))) {
      return false;
    }
    if (
      filters.specialization &&
      (!meta || !matchesText(meta.specialization, filters.specialization))
    ) {
      return false;
    }
    if (
      filters.supervisorId &&
      meta?.supervisorId !== filters.supervisorId
    ) {
      return false;
    }
    if (
      filters.state &&
      projectStateByAssignmentId.get(defense.projectId) !== filters.state
    ) {
      return false;
    }
    return true;
  });
}

function countBy(
  values: readonly string[],
  labelFrom: (value: string) => string = (value) => value,
): BreakdownItem[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    const key = value.trim() || "Non renseigné";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label: labelFrom(label), count }))
    .sort(
      (a, b) =>
        b.count - a.count || a.label.localeCompare(b.label, "fr-FR"),
    );
}

export function summarizeSubjectStatistics(
  subjects: readonly SubjectProposalDTO[],
): StatisticsSubjectStats {
  const base = {
    total: subjects.length,
    pending: 0,
    accepted: 0,
    rejected: 0,
    published: 0,
  };
  let totalPlaces = 0;
  for (const subject of subjects) {
    base[subject.status] += 1;
    if (subject.published) base.published += 1;
    totalPlaces += subject.availablePlaces;
  }
  return {
    ...base,
    totalPlaces,
    byDomain: countBy(subjects.map((subject) => subject.domain)),
    bySpecialization: countBy(
      subjects.map((subject) => subject.specialization),
    ),
  };
}

export interface TeamStatRecord {
  id: string;
  memberCount: number;
  pendingInvitationCount: number;
}

export function summarizeTeams(
  teams: readonly TeamStatRecord[],
  assignedTeamIds: ReadonlySet<string>,
): StatisticsTeamStats {
  const complete = teams.filter((team) => team.memberCount >= 2).length;
  const assigned = teams.filter((team) => assignedTeamIds.has(team.id)).length;
  return {
    total: teams.length,
    complete,
    incomplete: teams.length - complete,
    studentCount: teams.reduce((sum, team) => sum + team.memberCount, 0),
    pendingInvitations: teams.reduce(
      (sum, team) => sum + team.pendingInvitationCount,
      0,
    ),
    assigned,
    unassigned: teams.length - assigned,
  };
}

export function summarizeSupervisorWorkload(
  assignments: readonly AssignmentDTO[],
): SupervisorWorkloadItem[] {
  const bySupervisor = new Map<
    string,
    { supervisorId: string | null; supervisorName: string; count: number; activeCount: number }
  >();
  for (const assignment of assignments) {
    const key = assignment.supervisorId ?? "__unassigned__";
    const current = bySupervisor.get(key) ?? {
      supervisorId: assignment.supervisorId,
      supervisorName: assignment.supervisorName ?? "Non affecté",
      count: 0,
      activeCount: 0,
    };
    current.count += 1;
    if (assignment.status === "active") current.activeCount += 1;
    bySupervisor.set(key, current);
  }
  return Array.from(bySupervisor.values()).sort(
    (a, b) =>
      b.count - a.count ||
      a.supervisorName.localeCompare(b.supervisorName, "fr-FR"),
  );
}

export function summarizeAssignmentStatistics(
  assignments: readonly AssignmentDTO[],
): StatisticsAssignmentStats {
  return {
    ...summarizeAssignments(assignments),
    supervisorWorkload: summarizeSupervisorWorkload(assignments),
  };
}

export function summarizeProjectStatistics(
  projects: readonly ProjectSummaryDTO[],
) {
  return summarizeProjects(projects);
}

export function summarizeDefenseStatistics(
  defenses: readonly GraduationSummaryDTO[],
) {
  return summarizeDefenses(defenses);
}

/** Distinct filter option values from the unfiltered accessible datasets. */
export function buildFilterOptions(input: {
  subjects: readonly SubjectProposalDTO[];
  assignments: readonly AssignmentDTO[];
  projects: readonly ProjectSummaryDTO[];
  defenses: readonly GraduationSummaryDTO[];
  assignmentMetaById: ReadonlyMap<string, DefenseAssignmentMeta>;
}): {
  domains: string[];
  specializations: string[];
  supervisors: { id: string; name: string }[];
} {
  const domains = new Set<string>();
  const specializations = new Set<string>();
  const supervisors = new Map<string, string>();

  for (const subject of input.subjects) {
    if (subject.domain.trim()) domains.add(subject.domain.trim());
    if (subject.specialization.trim()) {
      specializations.add(subject.specialization.trim());
    }
  }
  for (const project of input.projects) {
    if (project.subjectDomain.trim()) domains.add(project.subjectDomain.trim());
    if (project.subjectSpecialization.trim()) {
      specializations.add(project.subjectSpecialization.trim());
    }
    if (project.supervisorId && project.supervisorName) {
      supervisors.set(project.supervisorId, project.supervisorName);
    }
  }
  for (const assignment of input.assignments) {
    if (assignment.subjectDomain.trim()) domains.add(assignment.subjectDomain.trim());
    if (assignment.subjectSpecialization.trim()) {
      specializations.add(assignment.subjectSpecialization.trim());
    }
    if (assignment.supervisorId && assignment.supervisorName) {
      supervisors.set(assignment.supervisorId, assignment.supervisorName);
    }
  }
  for (const meta of input.assignmentMetaById.values()) {
    if (meta.domain.trim()) domains.add(meta.domain.trim());
    if (meta.specialization.trim()) specializations.add(meta.specialization.trim());
  }

  return {
    domains: Array.from(domains).sort((a, b) => a.localeCompare(b, "fr-FR")),
    specializations: Array.from(specializations).sort((a, b) =>
      a.localeCompare(b, "fr-FR"),
    ),
    supervisors: Array.from(supervisors.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr-FR")),
  };
}

/** Escape one CSV cell (RFC 4180 quoting + spreadsheet formula protection). */
export function escapeCsvCell(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : String(value);
  // Prevent CSV/formula injection when the file is opened in a spreadsheet.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function serializeExportTable(
  table: ExportTable,
  format: ExportFormat,
): string {
  if (format === "json") {
    return JSON.stringify(
      table.rows.map((row) => {
        const entry: ExportRow = {};
        for (const column of table.columns) {
          entry[column.key] = row[column.key] ?? null;
        }
        return entry;
      }),
      null,
      2,
    );
  }
  const header = table.columns
    .map((column: ExportColumn) => escapeCsvCell(column.label))
    .join(",");
  const lines = table.rows.map((row) =>
    table.columns
      .map((column) => escapeCsvCell(row[column.key]))
      .join(","),
  );
  // BOM helps Excel open UTF-8 accents correctly.
  return `\uFEFF${[header, ...lines].join("\r\n")}\r\n`;
}

export function buildExportFileName(
  dataset: string,
  format: ExportFormat,
  now: Date = new Date(),
): string {
  const date = now.toISOString().slice(0, 10);
  return `pfe-${dataset}-${date}.${format}`;
}
