import { defineRelations, sql } from "drizzle-orm";
import {
  index,
  sqliteTable,
  text,
  integer,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { ROLES } from "../auth/roles";
import { SUBJECT_STATUSES } from "../subjects/subject.constants";
import { TEAM_INVITATION_STATUSES, TEAM_MEMBER_ROLES } from "../teams/team.constants";
import { APPLICATION_STATUSES } from "../applications/application.constants";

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

export const relations = defineRelations({
  users,
  sessions,
  subjects,
  teams,
  teamMembers,
  teamInvitations,
  applications,
  assignments,
});
