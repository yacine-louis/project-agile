import { defineRelations } from "drizzle-orm";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { ROLES } from "../auth/roles";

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

export const relations = defineRelations({ users, sessions });
