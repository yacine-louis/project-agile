/**
 * Module 6 — Communication et pilotage : notifications (client-safe).
 *
 * A notification is an in-app message addressed to a single user, created by
 * the relevant service layer when an important PFE event happens (application
 * decisions, validations/rejections, meetings, deadlines, ...). It is never
 * editable by the recipient beyond marking it as read.
 */

export const NOTIFICATION_TYPES = [
  "invitation_received",
  "invitation_response",
  "application_submitted",
  "application_accepted",
  "application_rejected",
  "subject_validated",
  "subject_rejected",
  "supervisor_assigned",
  "milestone_created",
  "milestone_updated",
  "milestone_due_soon",
  "milestone_overdue",
  "document_uploaded",
  "document_accepted",
  "document_revision_requested",
  "meeting_requested",
  "meeting_accepted",
  "meeting_declined",
  "comment_created",
  "comment_addressed",
  "dossier_submitted",
  "dossier_verified",
  "dossier_correction_requested",
  "graduation_scheduled",
  "graduation_unscheduled",
  "graduation_upcoming",
  "graduation_result_published",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  invitation_received: "Invitation d'équipe",
  invitation_response: "Réponse à une invitation",
  application_submitted: "Nouvelle candidature",
  application_accepted: "Candidature acceptée",
  application_rejected: "Candidature rejetée",
  subject_validated: "Sujet accepté",
  subject_rejected: "Sujet rejeté",
  supervisor_assigned: "Encadrant affecté",
  milestone_created: "Nouveau jalon",
  milestone_updated: "Jalon modifié",
  milestone_due_soon: "Échéance proche",
  milestone_overdue: "Échéance dépassée",
  document_uploaded: "Nouveau livrable",
  document_accepted: "Livrable accepté",
  document_revision_requested: "Révision demandée",
  meeting_requested: "Demande de rendez-vous",
  meeting_accepted: "Rendez-vous confirmé",
  meeting_declined: "Rendez-vous refusé",
  comment_created: "Nouveau commentaire",
  comment_addressed: "Retour pris en compte",
  dossier_submitted: "Dossier de soutenance déposé",
  dossier_verified: "Dossier vérifié",
  dossier_correction_requested: "Correction du dossier demandée",
  graduation_scheduled: "Soutenance planifiée",
  graduation_unscheduled: "Soutenance annulée",
  graduation_upcoming: "Soutenance imminente",
  graduation_result_published: "Résultats publiés",
};

export const NOTIFICATION_LIMITS = {
  titleMax: 180,
  bodyMax: 1200,
  linkMax: 300,
  listLimit: 100,
  /** Milestones/defenses due within this many days trigger a reminder. */
  deadlineWindowDays: 3,
} as const;

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListDTO {
  notifications: NotificationDTO[];
  unreadCount: number;
}

export type NotificationAction =
  | { ok: true }
  | { ok: false; error: string };
