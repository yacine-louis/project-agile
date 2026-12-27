import { defineRelations, sql } from "drizzle-orm";
import {
  index,
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { ROLES } from "../auth/roles";
import { SUBJECT_STATUSES } from "../subjects/subject.constants";
import { TEAM_INVITATION_STATUSES, TEAM_MEMBER_ROLES } from "../teams/team.constants";
import { APPLICATION_STATUSES } from "../applications/application.constants";
import {
  DELIVERABLE_TYPES,
  DOCUMENT_REVIEW_STATUSES,
  MEETING_STATUSES,
  MILESTONE_STATUSES,
} from "../projects/project.constants";
import {
  GRADUATION_RESULTS,
  GRADUATION_STATUSES,
  JURY_ROLES,
} from "../graduations/graduation.constants";
import { NOTIFICATION_TYPES } from "../notifications/notification.constants";

export const users = sqliteTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  isActive: integer("is_active", { mode: "boolean" })
    .notNull()
    .default(true),
  // Self-service profile (Module 1). Role-specific columns stay null for
  // roles they do not apply to; the profile server functions enforce that.
  phone: text("phone"),
  // Student only.
  studentNumber: text("student_number"), // matricule / numéro d'apogée
  program: text("program"), // filière
  level: text("level"), // niveau d'études (see STUDENT_LEVELS)
  // Teacher / supervisor / responsable.
  department: text("department"), // département
  specialty: text("specialty"), // spécialité (teacher & supervisor)
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const sessions = sqliteTable("sessions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // SHA-256 hash of the opaque session token sent in the cookie.
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * Module 2 — PFE subject proposals.
 *
 * Lifecycle: a proposal starts `pending`; the PFE manager accepts or rejects
 * it (`validatedBy` / `validatedAt` / `decisionComment` record the decision).
 * Only an `accepted` proposal can be `published` to the student catalogue.
 * Any edit by the owner resets the proposal to `pending` and unpublishes it.
 */
export const subjects = sqliteTable("subjects", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text("title").notNull(),
  description: text("description").notNull(),
  domain: text("domain").notNull(),
  specialization: text("specialization").notNull(),
  keywords: text("keywords").notNull().default(""),
  supervisorName: text("supervisor_name").notNull(),
  supervisionInfo: text("supervision_info").notNull(),
  availablePlaces: integer("available_places").notNull(),
  status: text("status", { enum: SUBJECT_STATUSES })
    .notNull()
    .default("pending"),
  published: integer("published", { mode: "boolean" })
    .notNull()
    .default(false),
  proposedBy: text("proposed_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  validatedBy: text("validated_by").references(() => users.id, {
    onDelete: "set null",
  }),
  validatedAt: integer("validated_at", { mode: "timestamp_ms" }),
  decisionComment: text("decision_comment"),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * Module 3 — Équipes et affectations.
 *
 * `teams` holds the binôme (created by a student, who becomes its leader);
 * `team_members` holds the membership. `team_members.user_id` is UNIQUE so
 * a student can never belong to two teams at once — the database enforces
 * the rule on top of the service checks.
 */
export const teams = sqliteTable("teams", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  // The student who created the team (its leader). Also present in
  // `team_members` with role `leader`.
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const teamMembers = sqliteTable(
  "team_members",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    // UNIQUE: one team per student, ever.
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: TEAM_MEMBER_ROLES }).notNull().default("member"),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("team_members_team_user_unique").on(table.teamId, table.userId),
  ],
);

/**
 * Invitations between students. A partial unique index guarantees that a
 * team can only have one *pending* invitation for a given student at a
 * time (duplicate invitations are rejected by the database too).
 */
export const teamInvitations = sqliteTable(
  "team_invitations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    inviteeId: text("invitee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: TEAM_INVITATION_STATUSES })
      .notNull()
      .default("pending"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    respondedAt: integer("responded_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("team_invitations_pending_unique")
      .on(table.teamId, table.inviteeId)
      .where(sql`status = 'pending'`),
  ],
);

/**
 * Candidatures: a team applies for a published subject. A team can only
 * apply once per subject (unique index); the manager accepts or rejects.
 */
export const applications = sqliteTable(
  "applications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    submittedBy: text("submitted_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: APPLICATION_STATUSES })
      .notNull()
      .default("pending"),
    message: text("message").notNull().default(""),
    decisionBy: text("decision_by").references(() => users.id, {
      onDelete: "set null",
    }),
    decisionAt: integer("decision_at", { mode: "timestamp_ms" }),
    decisionComment: text("decision_comment"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("applications_team_subject_unique").on(
      table.teamId,
      table.subjectId,
    ),
  ],
);

/**
 * Affectations: the outcome of an accepted candidature.
 *
 * - `team_id` is UNIQUE: a team gets exactly one PFE project.
 * - `application_id` is UNIQUE: one assignment per accepted candidature.
 * - `subject_id` is indexed, not unique: a subject with several
 *   `available_places` can host several teams. Each assignment consumes
 *   one place (see `assignments.service.server.ts`), so a fully allocated
 *   subject leaves the Module 2 catalogue automatically.
 * - `supervisor_id` is nullable: the manager can allocate the subject
 *   first and assign the supervisor afterwards.
 */
export const assignments = sqliteTable(
  "assignments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    teamId: text("team_id")
      .notNull()
      .unique()
      .references(() => teams.id, { onDelete: "cascade" }),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    applicationId: text("application_id")
      .notNull()
      .unique()
      .references(() => applications.id, { onDelete: "cascade" }),
    supervisorId: text("supervisor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedBy: text("assigned_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedAt: integer("assigned_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    supervisorAssignedAt: integer("supervisor_assigned_at", {
      mode: "timestamp_ms",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("assignments_subject_idx").on(table.subjectId)],
);

/**
 * Module 4 — jalons et échéances d'un PFE (un PFE = une affectation).
 * `position` keeps a stable display order; `due_at` is the milestone deadline.
 */
export const projectMilestones = sqliteTable(
  "project_milestones",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    dueAt: integer("due_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", { enum: MILESTONE_STATUSES })
      .notNull()
      .default("not_started"),
    position: integer("position").notNull().default(0),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("project_milestones_assignment_idx").on(table.assignmentId)],
);

/**
 * Module 4 — versions intermédiaires des livrables.
 *
 * Each upload creates a new immutable row with an incremented `version` for
 * (`assignment_id`, `deliverable_type`). Binary bytes live on disk under
 * `UPLOAD_DIR`; `storage_key` is the relative file name. Review state
 * (`pending` → `accepted` / `revision_requested`) is attached to a version so
 * the full history remains available to the team and the supervisor.
 */
export const projectDocuments = sqliteTable(
  "project_documents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    milestoneId: text("milestone_id").references(() => projectMilestones.id, {
      onDelete: "set null",
    }),
    deliverableType: text("deliverable_type", { enum: DELIVERABLE_TYPES })
      .notNull(),
    title: text("title").notNull(),
    version: integer("version").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    storageKey: text("storage_key").notNull(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    reviewStatus: text("review_status", { enum: DOCUMENT_REVIEW_STATUSES })
      .notNull()
      .default("pending"),
    reviewedBy: text("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    reviewComment: text("review_comment"),
  },
  (table) => [
    uniqueIndex("project_documents_version_unique").on(
      table.assignmentId,
      table.deliverableType,
      table.version,
    ),
    index("project_documents_assignment_idx").on(table.assignmentId),
  ],
);

/** Module 4 — demandes de rendez-vous entre l'équipe et l'encadrant. */
export const projectMeetings = sqliteTable(
  "project_meetings",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestedAt: integer("requested_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    proposedAt: integer("proposed_at", { mode: "timestamp_ms" }).notNull(),
    agenda: text("agenda").notNull(),
    location: text("location").notNull().default(""),
    status: text("status", { enum: MEETING_STATUSES })
      .notNull()
      .default("pending"),
    decidedBy: text("decided_by").references(() => users.id, {
      onDelete: "set null",
    }),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
    responseNote: text("response_note"),
  },
  (table) => [index("project_meetings_assignment_idx").on(table.assignmentId)],
);

/**
 * Module 4 — commentaires de l'encadrant (généraux ou liés à une version de
 * livrable) et suivi de leur prise en compte par l'équipe.
 */
export const projectComments = sqliteTable(
  "project_comments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    documentId: text("document_id").references(() => projectDocuments.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    addressed: integer("addressed", { mode: "boolean" })
      .notNull()
      .default(false),
    addressedById: text("addressed_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    addressedAt: integer("addressed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("project_comments_assignment_idx").on(table.assignmentId)],
);

/**
 * Module 5 — soutenances de fin d'études (une par affectation / projet).
 *
 * Le dossier final référence les versions acceptées des livrables du Module 4
 * (`report_document_id`, `presentation_document_id`) ; la vérification par le
 * responsable, la planification (date, durée, salle) et la publication du
 * résultat sont tracées sur la même ligne.
 */
export const graduations = sqliteTable(
  "graduations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assignmentId: text("assignment_id")
      .notNull()
      .unique()
      .references(() => assignments.id, { onDelete: "cascade" }),
    status: text("status", { enum: GRADUATION_STATUSES })
      .notNull()
      .default("draft"),
    reportDocumentId: text("report_document_id").references(
      () => projectDocuments.id,
      { onDelete: "set null" },
    ),
    presentationDocumentId: text("presentation_document_id").references(
      () => projectDocuments.id,
      { onDelete: "set null" },
    ),
    repositoryUrl: text("repository_url"),
    jiraBoardUrl: text("jira_board_url"),
    notes: text("notes").notNull().default(""),
    submittedBy: text("submitted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    dossierVerifiedBy: text("dossier_verified_by").references(() => users.id, {
      onDelete: "set null",
    }),
    dossierVerifiedAt: integer("dossier_verified_at", { mode: "timestamp_ms" }),
    dossierCorrectionComment: text("dossier_correction_comment"),
    scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    room: text("room"),
    deliberation: text("deliberation"),
    finalGrade: real("final_grade"),
    result: text("result", { enum: GRADUATION_RESULTS }),
    publishedBy: text("published_by").references(() => users.id, {
      onDelete: "set null",
    }),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("graduations_status_scheduled_idx").on(table.status, table.scheduledAt),
    index("graduations_room_scheduled_idx").on(table.room, table.scheduledAt),
  ],
);

/** Membres du jury d'une soutenance (président, encadrant, examinateurs). */
export const graduationJuryMembers = sqliteTable(
  "graduation_jury_members",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    graduationId: text("graduation_id")
      .notNull()
      .references(() => graduations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: JURY_ROLES }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("graduation_jury_graduation_user_unique").on(
      table.graduationId,
      table.userId,
    ),
    uniqueIndex("graduation_jury_graduation_role_unique")
      .on(table.graduationId, table.role)
      .where(sql`role in ('president', 'supervisor')`),
    index("graduation_jury_user_idx").on(table.userId),
  ],
);

/** Évaluation individuelle d'un membre du jury (note sur 20 + appréciation). */
export const graduationEvaluations = sqliteTable(
  "graduation_evaluations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    graduationId: text("graduation_id")
      .notNull()
      .references(() => graduations.id, { onDelete: "cascade" }),
    juryMemberId: text("jury_member_id")
      .notNull()
      .references(() => graduationJuryMembers.id, { onDelete: "cascade" }),
    score: real("score").notNull(),
    appreciation: text("appreciation").notNull(),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("graduation_evaluations_graduation_jury_unique").on(
      table.graduationId,
      table.juryMemberId,
    ),
    index("graduation_evaluations_graduation_idx").on(table.graduationId),
  ],
);

/** Module 6 — in-app notifications delivered to a single recipient. */
export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", { enum: NOTIFICATION_TYPES }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    link: text("link").notNull().default(""),
    // Prevents duplicate deadline reminders (one row per user + dedupe key).
    dedupeKey: text("dedupe_key"),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("notifications_user_created_idx").on(table.userId, table.createdAt),
    uniqueIndex("notifications_user_dedupe_unique")
      .on(table.userId, table.dedupeKey)
      .where(sql`dedupe_key is not null`),
  ],
);

export const relations = defineRelations({
  users,
  sessions,
  subjects,
  teams,
  teamMembers,
  teamInvitations,
  applications,
  assignments,
  projectMilestones,
  projectDocuments,
  projectMeetings,
  projectComments,
  graduations,
  graduationJuryMembers,
  graduationEvaluations,
  notifications,
});
