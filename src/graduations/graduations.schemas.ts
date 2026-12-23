import * as v from "valibot";
import { GRADUATION_LIMITS, JURY_ROLES } from "./graduation.constants";

/**
 * Module 5 — validation schemas.
 *
 * Strict objects only: server-managed fields (`status`, `submittedBy`,
 * `verifiedAt`, `finalGrade`, `publishedBy`, ...) cannot be smuggled by a
 * client. Datetime inputs use `YYYY-MM-DDTHH:mm` interpreted as UTC on the
 * server (same convention as Module 4 meeting proposals).
 */

function requiredText(label: string, max: number) {
  return v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, `${label} est requis.`),
    v.maxLength(max, `${label} est trop long.`),
  );
}

function optionalText(label: string, max: number) {
  return v.pipe(
    v.string(),
    v.trim(),
    v.maxLength(max, `${label} est trop long.`),
  );
}

const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Identifiant manquant."),
);

const optionalUrl = v.optional(
  v.nullable(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(GRADUATION_LIMITS.urlMax, "L'URL est trop longue."),
      v.url("L'URL est invalide."),
    ),
  ),
);

/** Local datetime input `YYYY-MM-DDTHH:mm`, interpreted as UTC by the server. */
export const graduationAtSchema = v.pipe(
  v.string(),
  v.regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    "La date et l'heure doivent être au format AAAA-MM-JJTHH:MM.",
  ),
  v.check(
    (value) => !Number.isNaN(Date.parse(`${value}:00.000Z`)),
    "Date ou heure invalide.",
  ),
);

export const graduationIdSchema = v.strictObject({ graduationId: idSchema });

/** Student submission: selects accepted Module 4 report + presentation. */
export const submitFinalDossierSchema = v.strictObject({
  projectId: idSchema,
  reportDocumentId: idSchema,
  presentationDocumentId: idSchema,
  repositoryUrl: optionalUrl,
  jiraBoardUrl: optionalUrl,
  notes: v.optional(
    optionalText("Les notes", GRADUATION_LIMITS.notesMax),
  ),
});

/** PFE manager dossier verification (correction requires a comment). */
export const verifyDossierSchema = v.strictObject({
  graduationId: idSchema,
  decision: v.picklist(
    ["verified", "correction_requested"],
    "La décision doit être « verified » ou « correction_requested ».",
  ),
  comment: v.optional(
    optionalText("Le commentaire", GRADUATION_LIMITS.commentMax),
  ),
});

export const downloadGraduationDocumentSchema = v.strictObject({
  graduationId: idSchema,
  documentId: idSchema,
});

export const juryMemberInputSchema = v.strictObject({
  userId: idSchema,
  role: v.picklist(JURY_ROLES, "Rôle de membre du jury invalide."),
});

/** PFE manager scheduling (date, duration, room, jury composition). */
export const scheduleGraduationSchema = v.strictObject({
  graduationId: idSchema,
  scheduledAt: graduationAtSchema,
  durationMinutes: v.pipe(
    v.number("La durée est requise."),
    v.integer("La durée doit être un nombre entier de minutes."),
    v.minValue(
      GRADUATION_LIMITS.minDurationMinutes,
      `La durée minimale est de ${GRADUATION_LIMITS.minDurationMinutes} minutes.`,
    ),
    v.maxValue(
      GRADUATION_LIMITS.maxDurationMinutes,
      `La durée maximale est de ${GRADUATION_LIMITS.maxDurationMinutes} minutes.`,
    ),
  ),
  room: requiredText("La salle", GRADUATION_LIMITS.roomMax),
  jury: v.pipe(
    v.array(juryMemberInputSchema),
    v.minLength(
      GRADUATION_LIMITS.minJuryMembers,
      `Le jury doit comporter au moins ${GRADUATION_LIMITS.minJuryMembers} membres.`,
    ),
  ),
});

export const unscheduleGraduationSchema = graduationIdSchema;

/** Individual jury score on /20 with appreciation. */
export const submitEvaluationSchema = v.strictObject({
  graduationId: idSchema,
  score: v.pipe(
    v.number("La note est requise."),
    v.minValue(GRADUATION_LIMITS.minScore, "La note ne peut pas être négative."),
    v.maxValue(GRADUATION_LIMITS.maxScore, "La note ne peut pas dépasser 20."),
  ),
  appreciation: requiredText(
    "L'appréciation",
    GRADUATION_LIMITS.appreciationMax,
  ),
});

/** PFE manager publication of deliberation + computed results. */
export const publishGraduationResultsSchema = v.strictObject({
  graduationId: idSchema,
  deliberation: requiredText(
    "La délibération",
    GRADUATION_LIMITS.deliberationMax,
  ),
});

export type GraduationIdInput = v.InferOutput<typeof graduationIdSchema>;
export type SubmitFinalDossierInput = v.InferOutput<
  typeof submitFinalDossierSchema
>;
export type VerifyDossierInput = v.InferOutput<typeof verifyDossierSchema>;
export type DownloadGraduationDocumentInput = v.InferOutput<
  typeof downloadGraduationDocumentSchema
>;
export type JuryMemberInput = v.InferOutput<typeof juryMemberInputSchema>;
export type ScheduleGraduationInput = v.InferOutput<
  typeof scheduleGraduationSchema
>;
export type UnscheduleGraduationInput = v.InferOutput<
  typeof unscheduleGraduationSchema
>;
export type SubmitEvaluationInput = v.InferOutput<typeof submitEvaluationSchema>;
export type PublishGraduationResultsInput = v.InferOutput<
  typeof publishGraduationResultsSchema
>;
