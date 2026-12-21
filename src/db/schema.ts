import { defineRelations } from "drizzle-orm";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { ROLES } from "../auth/roles";
import { SUBJECT_STATUSES } from "../subjects/subject.constants";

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

export const relations = defineRelations({ users, sessions, subjects });
