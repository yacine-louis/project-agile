import * as v from "valibot";
import { PROGRESS_STATES } from "~/projects/project.constants";
import {
  EMPTY_STATISTICS_FILTERS,
  EXPORT_DATASETS,
  EXPORT_FORMATS,
} from "./statistics.constants";

/**
 * Module 6 — validation schemas for statistics filters and authorized exports.
 * Strict objects reject unexpected server-managed fields.
 */

const filterText = (label: string) =>
  v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(100, `${label} : 100 caractères maximum.`),
    ),
    "",
  );

export const statisticsFiltersSchema = v.strictObject({
  domain: filterText("Le domaine"),
  specialization: filterText("La spécialisation"),
  supervisorId: filterText("L'encadrant"),
  state: v.optional(v.union([v.literal(""), v.picklist(PROGRESS_STATES)]), ""),
});

export const exportDataSchema = v.strictObject({
  dataset: v.picklist(
    EXPORT_DATASETS,
    "Jeu de données d'export inconnu.",
  ),
  format: v.picklist(EXPORT_FORMATS, "Format d'export inconnu."),
  filters: v.optional(statisticsFiltersSchema, EMPTY_STATISTICS_FILTERS),
});

export type StatisticsFiltersInput = v.InferOutput<
  typeof statisticsFiltersSchema
>;
export type ExportDataInput = v.InferOutput<typeof exportDataSchema>;
