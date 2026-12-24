/**
 * Module 6 — Statistics and authorized exports (client-safe DTOs).
 *
 * The PFE manager (`statistics:read`, `exports:generate`) gets global
 * aggregates and exports. Supervisors (`statistics:readSupervised`) get the
 * same statistics restricted to the PFE projects they supervise.
 */

import type {
  DashboardAssignmentStats,
  DashboardDefenseStats,
  DashboardProjectStats,
  DashboardSubjectStats,
} from "~/dashboard/dashboard.constants";
import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { GraduationSummaryDTO } from "~/graduations/graduation.constants";
import type {
  ProgressState,
  ProjectSummaryDTO,
} from "~/projects/project.constants";
import type { SubjectProposalDTO } from "~/subjects/subject.constants";

export interface StatisticsFilters {
  domain: string;
  specialization: string;
  supervisorId: string;
  /** Empty string means all progress states. */
  state: ProgressState | "";
}

export const EMPTY_STATISTICS_FILTERS: StatisticsFilters = {
  domain: "",
  specialization: "",
  supervisorId: "",
  state: "",
};

export interface BreakdownItem {
  label: string;
  count: number;
}

export interface StatisticsTeamStats {
  total: number;
  complete: number;
  incomplete: number;
  studentCount: number;
  pendingInvitations: number;
  assigned: number;
  unassigned: number;
}

export interface SupervisorWorkloadItem {
  supervisorId: string | null;
  supervisorName: string;
  count: number;
  activeCount: number;
}

export interface StatisticsSubjectStats extends DashboardSubjectStats {
  totalPlaces: number;
  byDomain: BreakdownItem[];
  bySpecialization: BreakdownItem[];
}

export interface StatisticsAssignmentStats extends DashboardAssignmentStats {
  supervisorWorkload: SupervisorWorkloadItem[];
}

export interface StatisticsFilterOptions {
  domains: string[];
  specializations: string[];
  supervisors: { id: string; name: string }[];
}

export interface StatisticsDTO {
  /** `all` for the PFE manager, `supervised` for a supervisor. */
  scope: "all" | "supervised";
  filters: StatisticsFilters;
  filterOptions: StatisticsFilterOptions;
  subjectStats: StatisticsSubjectStats;
  teamStats: StatisticsTeamStats;
  assignmentStats: StatisticsAssignmentStats;
  projectStats: DashboardProjectStats;
  defenseStats: DashboardDefenseStats;
  subjects: SubjectProposalDTO[];
  assignments: AssignmentDTO[];
  projects: ProjectSummaryDTO[];
  defenses: GraduationSummaryDTO[];
}

export const EXPORT_DATASETS = [
  "subjects",
  "teams",
  "assignments",
  "projects",
  "defenses",
  "results",
] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];

export const EXPORT_DATASET_LABELS: Record<ExportDataset, string> = {
  subjects: "Sujets proposés",
  teams: "Équipes",
  assignments: "Affectations",
  projects: "Suivi des PFE",
  defenses: "Planning des soutenances",
  results: "Résultats publiés",
};

export const EXPORT_DATASET_DESCRIPTIONS: Record<ExportDataset, string> = {
  subjects: "Propositions de sujets avec statut, publication et places.",
  teams: "Binômes, membres, affectation et encadrant.",
  assignments: "Affectations des équipes et encadrants.",
  projects: "Avancement, échéances et actions en attente des PFE.",
  defenses: "Dossiers de soutenance, planification et jurys.",
  results: "Résultats déjà publiés uniquement (moyennes et décisions).",
};

export const EXPORT_FORMATS = ["csv", "json"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_FORMAT_LABELS: Record<ExportFormat, string> = {
  csv: "CSV (Excel)",
  json: "JSON",
};

export type ExportRow = Record<string, string | number | boolean | null>;

export interface ExportColumn {
  key: string;
  label: string;
}

export interface ExportTable {
  columns: ExportColumn[];
  rows: ExportRow[];
}

export interface ExportResultDTO {
  dataset: ExportDataset;
  format: ExportFormat;
  fileName: string;
  mimeType: string;
  content: string;
  rowCount: number;
}
