import * as v from "valibot";
import {
  DELIVERABLE_TYPES,
  MILESTONE_STATUSES,
  PROJECT_LIMITS,
} from "./project.constants";

/**
 * Module 4 — validation schemas.
 *
 * Strict objects only: server-managed fields (`status`, `version`,
 * `uploadedBy`, `reviewedAt`, `addressed`, ...) cannot be smuggled by a client.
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

const projectIdField = { projectId: idSchema };

/** ISO calendar date `YYYY-MM-DD` (deadline end of day, UTC). */
export const dueDateSchema = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d{2}-\d{2}$/, "La date doit être au format AAAA-MM-JJ."),
  v.check(
    (value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)),
    "Date invalide.",
  ),
);

/** Local datetime input `YYYY-MM-DDTHH:mm`, interpreted as UTC by the server. */
export const proposedAtSchema = v.pipe(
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

export const projectIdSchema = v.strictObject(projectIdField);

export const createMilestoneSchema = v.strictObject({
  ...projectIdField,
  title: requiredText("Le titre du jalon", PROJECT_LIMITS.titleMax),
  description: v.optional(
    optionalText("La description", PROJECT_LIMITS.descriptionMax),
  ),
  dueDate: dueDateSchema,
});

export const updateMilestoneSchema = v.strictObject({
  ...projectIdField,
  milestoneId: idSchema,
  title: v.optional(requiredText("Le titre du jalon", PROJECT_LIMITS.titleMax)),
  description: v.optional(
    optionalText("La description", PROJECT_LIMITS.descriptionMax),
  ),
  dueDate: v.optional(dueDateSchema),
});

export const updateMilestoneStatusSchema = v.strictObject({
  ...projectIdField,
  milestoneId: idSchema,
  status: v.picklist(MILESTONE_STATUSES, "Statut de jalon invalide."),
});

export const deleteMilestoneSchema = v.strictObject({
  ...projectIdField,
  milestoneId: idSchema,
});

/** Validated metadata for a deliverable upload (bytes are handled separately). */
export const uploadDocumentMetaSchema = v.strictObject({
  ...projectIdField,
  deliverableType: v.picklist(DELIVERABLE_TYPES, "Type de livrable invalide."),
  title: requiredText("Le titre du livrable", PROJECT_LIMITS.titleMax),
  milestoneId: v.optional(v.nullable(idSchema)),
  fileName: requiredText("Le nom du fichier", PROJECT_LIMITS.fileNameMax),
  mimeType: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, "Type MIME manquant."),
    v.maxLength(120, "Type MIME invalide."),
  ),
  fileSize: v.pipe(
    v.number("Taille de fichier manquante."),
    v.integer(),
    v.minValue(1, "Le fichier est vide."),
    v.maxValue(
      PROJECT_LIMITS.fileMaxBytes,
      `Le fichier ne peut pas dépasser ${PROJECT_LIMITS.fileMaxBytes / (1024 * 1024)} Mo.`,
    ),
  ),
});

/** Review of a specific document version (encadrant / responsable only). */
export const reviewDocumentSchema = v.strictObject({
  ...projectIdField,
  documentId: idSchema,
  decision: v.picklist(
    ["accepted", "revision_requested"],
    "La décision doit être « accepted » ou « revision_requested ».",
  ),
  comment: v.optional(optionalText("Le commentaire", PROJECT_LIMITS.commentMax)),
});

export const documentIdSchema = v.strictObject({
  ...projectIdField,
  documentId: idSchema,
});

export const requestMeetingSchema = v.strictObject({
  ...projectIdField,
  proposedAt: proposedAtSchema,
  agenda: requiredText("L'ordre du jour", PROJECT_LIMITS.agendaMax),
  location: v.optional(optionalText("Le lieu", PROJECT_LIMITS.locationMax)),
});

export const decideMeetingSchema = v.strictObject({
  ...projectIdField,
  meetingId: idSchema,
  decision: v.picklist(["accepted", "declined"], "Décision invalide."),
  responseNote: v.optional(
    optionalText("La note de réponse", PROJECT_LIMITS.commentMax),
  ),
});

export const completeMeetingSchema = v.strictObject({
  ...projectIdField,
  meetingId: idSchema,
});

export const createCommentSchema = v.strictObject({
  ...projectIdField,
  body: requiredText("Le commentaire", PROJECT_LIMITS.commentMax),
  documentId: v.optional(v.nullable(idSchema)),
});

export const addressCommentSchema = v.strictObject({
  ...projectIdField,
  commentId: idSchema,
});

export type ProjectIdInput = v.InferOutput<typeof projectIdSchema>;
export type DocumentIdInput = v.InferOutput<typeof documentIdSchema>;
export type CreateMilestoneInput = v.InferOutput<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = v.InferOutput<typeof updateMilestoneSchema>;
export type UpdateMilestoneStatusInput = v.InferOutput<
  typeof updateMilestoneStatusSchema
>;
export type DeleteMilestoneInput = v.InferOutput<typeof deleteMilestoneSchema>;
export type UploadDocumentMetaInput = v.InferOutput<
  typeof uploadDocumentMetaSchema
>;
export type ReviewDocumentInput = v.InferOutput<typeof reviewDocumentSchema>;
export type RequestMeetingInput = v.InferOutput<typeof requestMeetingSchema>;
export type DecideMeetingInput = v.InferOutput<typeof decideMeetingSchema>;
export type CompleteMeetingInput = v.InferOutput<typeof completeMeetingSchema>;
export type CreateCommentInput = v.InferOutput<typeof createCommentSchema>;
export type AddressCommentInput = v.InferOutput<typeof addressCommentSchema>;

/** Keep type imports used by downstream DTOs consistent with the catalog. */
export type { MeetingStatus, DocumentReviewStatus } from "./project.constants";
