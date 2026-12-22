import * as v from "valibot";
import { APPLICATION_LIMITS } from "./application.constants";

/**
 * Module 3 — candidature validation schemas.
 *
 * Strict objects: server-managed fields (status, decision, timestamps, ...)
 * are rejected if a client tries to smuggle them into a request.
 */

const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Identifiant manquant."),
);

export const applyToSubjectSchema = v.strictObject({
  subjectId: idSchema,
  message: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(
        APPLICATION_LIMITS.messageMax,
        `Le message ne peut pas dépasser ${APPLICATION_LIMITS.messageMax} caractères.`,
      ),
    ),
    "",
  ),
});

export const reviewApplicationSchema = v.strictObject({
  applicationId: idSchema,
  decision: v.picklist(
    ["accepted", "rejected"],
    "La décision doit être « accepted » ou « rejected ».",
  ),
  comment: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(
        APPLICATION_LIMITS.commentMax,
        `Le commentaire ne peut pas dépasser ${APPLICATION_LIMITS.commentMax} caractères.`,
      ),
    ),
    "",
  ),
});

export type ApplyToSubjectInput = v.InferOutput<typeof applyToSubjectSchema>;
export type ReviewApplicationInput = v.InferOutput<
  typeof reviewApplicationSchema
>;
