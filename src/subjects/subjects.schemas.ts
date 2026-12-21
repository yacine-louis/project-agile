import * as v from "valibot";
import { SUBJECT_LIMITS } from "./subject.constants";

/**
 * Module 2 — proposal validation schemas.
 *
 * All schemas are strict objects: server-managed fields (`status`,
 * `published`, `proposedBy`, `validatedBy`, `validatedAt`, ...) are rejected
 * if a client tries to smuggle them into a create/update request.
 */

function requiredText(label: string, max: number) {
  return v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, `${label} est requis.`),
    v.maxLength(max, `${label} est trop long.`),
  );
}

const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Identifiant manquant."),
);

const keywordsSchema = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(SUBJECT_LIMITS.keywordsMax, "Les mots-clés sont trop longs."),
);

const placesSchema = v.pipe(
  v.number("Le nombre de places est requis."),
  v.integer("Le nombre de places doit être un entier."),
  v.minValue(
    SUBJECT_LIMITS.placesMin,
    `Le nombre de places doit être au moins ${SUBJECT_LIMITS.placesMin}.`,
  ),
  v.maxValue(
    SUBJECT_LIMITS.placesMax,
    `Le nombre de places ne peut pas dépasser ${SUBJECT_LIMITS.placesMax}.`,
  ),
);

const subjectFields = {
  title: requiredText("Le titre", SUBJECT_LIMITS.titleMax),
  description: requiredText("La description", SUBJECT_LIMITS.descriptionMax),
  domain: requiredText("Le domaine", SUBJECT_LIMITS.domainMax),
  specialization: requiredText(
    "La spécialisation",
    SUBJECT_LIMITS.specializationMax,
  ),
  keywords: v.optional(keywordsSchema, ""),
  supervisorName: requiredText(
    "L'encadrant proposé",
    SUBJECT_LIMITS.supervisorNameMax,
  ),
  supervisionInfo: requiredText(
    "Les informations d'encadrement",
    SUBJECT_LIMITS.supervisionInfoMax,
  ),
  availablePlaces: placesSchema,
};

export const createSubjectSchema = v.strictObject(subjectFields);

export const updateSubjectSchema = v.strictObject({
  id: idSchema,
  ...subjectFields,
});

export const validateSubjectSchema = v.strictObject({
  id: idSchema,
  decision: v.picklist(
    ["accepted", "rejected"],
    "La décision doit être « accepted » ou « rejected ».",
  ),
  comment: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(SUBJECT_LIMITS.commentMax, "Le commentaire est trop long."),
    ),
    "",
  ),
});

export const publishSubjectSchema = v.strictObject({
  id: idSchema,
  published: v.boolean(),
});

export const catalogFiltersSchema = v.object({
  q: v.optional(
    v.pipe(v.string(), v.trim(), v.maxLength(SUBJECT_LIMITS.titleMax)),
    "",
  ),
  specialization: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(SUBJECT_LIMITS.specializationMax),
    ),
    "",
  ),
  domain: v.optional(
    v.pipe(v.string(), v.trim(), v.maxLength(SUBJECT_LIMITS.domainMax)),
    "",
  ),
  supervisor: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(SUBJECT_LIMITS.supervisorNameMax),
    ),
    "",
  ),
});

export type CreateSubjectInput = v.InferOutput<typeof createSubjectSchema>;
export type UpdateSubjectInput = v.InferOutput<typeof updateSubjectSchema>;
export type ValidateSubjectInput = v.InferOutput<typeof validateSubjectSchema>;
export type PublishSubjectInput = v.InferOutput<typeof publishSubjectSchema>;
