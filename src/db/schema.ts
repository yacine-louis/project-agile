import { defineRelations } from "drizzle-orm";
import {
  primaryKey,
  sqliteTable,
  text,
  integer,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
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

/**
 * Module 3 — Équipes et affectations: team constitution.
 *
 * `teams.leaderId` is the single source of truth for who leads the team
 * (the student who created it). `team_members` is the membership join table;
 * the leader is also a member row so membership queries stay uniform.
 *
 * A student belongs to at most one team (unique index on `user_id`), which
 * is what the "Mon équipe" view assumes. Invitations, applications and
 * assignments (later Module 3 work) can reference `teams.id`.
 */
export const teams = sqliteTable("teams", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  // The student who created the team — the team leader/owner.
  leaderId: text("leader_id")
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
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.userId] }),
    // One team per student.
    uniqueIndex("team_members_user_id_unique").on(table.userId),
  ],
);

/**
 * Module 3 — invitations between students (team constitution).
 *
 * A team leader invites another student; the invited student accepts or
 * declines. Accepting inserts the student into `team_members` (enforced to
 * one team per student by the unique index there). `invitedById` records who
 * sent the invitation (always the leader at the time).
 *
 * One row per (team, student): re-inviting after a decline/cancel flips the
 * same row back to `pending` instead of creating a duplicate.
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
    invitedUserId: text("invited_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    invitedById: text("invited_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", {
      enum: ["pending", "accepted", "declined", "cancelled"],
    })
      .notNull()
      .default("pending"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    respondedAt: integer("responded_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("team_invitations_team_user_unique").on(
      table.teamId,
      table.invitedUserId,
    ),
  ],
);

export const relations = defineRelations(
  { users, sessions, teams, teamMembers, teamInvitations },
  (r) => ({
    users: {
      ledTeams: r.many.teams({ from: r.users.id, to: r.teams.leaderId }),
      teamMemberships: r.many.teamMembers({
        from: r.users.id,
        to: r.teamMembers.userId,
      }),
      sentInvitations: r.many.teamInvitations({
        from: r.users.id,
        to: r.teamInvitations.invitedById,
      }),
      receivedInvitations: r.many.teamInvitations({
        from: r.users.id,
        to: r.teamInvitations.invitedUserId,
      }),
    },
    teams: {
      leader: r.one.users({
        from: r.teams.leaderId,
        to: r.users.id,
        optional: false,
      }),
      members: r.many.teamMembers({
        from: r.teams.id,
        to: r.teamMembers.teamId,
      }),
      invitations: r.many.teamInvitations({
        from: r.teams.id,
        to: r.teamInvitations.teamId,
      }),
    },
    teamMembers: {
      team: r.one.teams({
        from: r.teamMembers.teamId,
        to: r.teams.id,
        optional: false,
      }),
      user: r.one.users({
        from: r.teamMembers.userId,
        to: r.users.id,
        optional: false,
      }),
    },
    teamInvitations: {
      team: r.one.teams({
        from: r.teamInvitations.teamId,
        to: r.teams.id,
        optional: false,
      }),
      invitedUser: r.one.users({
        from: r.teamInvitations.invitedUserId,
        to: r.users.id,
        optional: false,
      }),
      invitedBy: r.one.users({
        from: r.teamInvitations.invitedById,
        to: r.users.id,
        optional: false,
      }),
    },
  }),
);
