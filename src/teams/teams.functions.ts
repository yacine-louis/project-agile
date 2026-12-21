import { createServerFn } from "@tanstack/react-start";
import type { Permission } from "~/auth/permissions";
import type { PublicUser } from "~/auth/roles";
import {
  cancelInvitationSchema,
  createTeamSchema,
  inviteStudentSchema,
  removeMemberSchema,
  renameTeamSchema,
  respondInvitationSchema,
  searchStudentsSchema,
  TEAM_MAX_MEMBERS,
  type ReceivedInvitationView,
  type SentInvitationView,
  type StudentCandidate,
  type TeamMemberView,
  type TeamView,
} from "./team.schemas";

/**
 * Module 3 — Équipes et affectations: team constitution.
 *
 * Covers: create a team, view it, rename it, invite another student, answer
 * an invitation, remove a member.
 *
 * Authorization model (same as Module 1):
 * - Every function re-checks the caller's permission server-side through
 *   `requirePermission` (`~/auth/authorize.server`); the route loader guard
 *   is only UX.
 * - No function accepts a team id from the client. The team is always
 *   resolved from the session user, so a student can never act on another
 *   student's team.
 * - Team-level actions (rename, invite, cancel an invitation, remove a
 *   member) additionally require the caller to be the team leader.
 *
 * Scope note: subject applications and assignments belong to the same module
 * but depend on Module 2 (PFE subjects), which is not implemented yet.
 */

export type TeamResult =
  | { ok: true; team: TeamView }
  | { ok: false; error: string };

export type InvitationsResult =
  | { ok: true; invitations: SentInvitationView[] }
  | { ok: false; error: string };

export type RespondInvitationResult =
  | { ok: true; accepted: boolean; team: TeamView | null }
  | { ok: false; error: string };

const ALREADY_IN_TEAM = "Vous appartenez déjà à une équipe.";
const NOT_IN_TEAM = "Vous n'appartenez à aucune équipe.";
const LEADER_ONLY = "Seul le chef d'équipe peut effectuer cette action.";
const TEAM_FULL = `L'équipe est complète (${TEAM_MAX_MEMBERS} membres maximum).`;

async function requireTeamPermission(permission: Permission): Promise<PublicUser> {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission(permission);
}

/** The team id the user belongs to, or null. */
async function getMembershipTeamId(userId: string): Promise<string | null> {
  const { db } = await import("~/db/client");
  const { teamMembers } = await import("~/db/schema");
  const { eq } = await import("drizzle-orm");

  const rows = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, userId))
    .limit(1);
  return rows[0]?.teamId ?? null;
}

/** The team the user leads, or null when they are not a leader. */
async function getLedTeam(userId: string) {
  const { db } = await import("~/db/client");
  const { teams } = await import("~/db/schema");
  const { eq } = await import("drizzle-orm");

  const rows = await db
    .select()
    .from(teams)
    .where(eq(teams.leaderId, userId))
    .limit(1);
  return rows[0] ?? null;
}

/** Number of students currently in a team. */
async function countMembers(teamId: string): Promise<number> {
  const { db } = await import("~/db/client");
  const { teamMembers } = await import("~/db/schema");
  const { count, eq } = await import("drizzle-orm");

  const rows = await db
    .select({ value: count() })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, teamId));
  return rows[0]?.value ?? 0;
}

/** Build the team view (leader + members) for a team id, or null if gone. */
async function loadTeamView(teamId: string): Promise<TeamView | null> {
  const { db } = await import("~/db/client");
  const { teams, teamMembers, users } = await import("~/db/schema");
  const { asc, eq } = await import("drizzle-orm");

  const teamRows = await db
    .select()
    .from(teams)
    .where(eq(teams.id, teamId))
    .limit(1);
  const team = teamRows[0];
  if (!team) return null;

  const memberRows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      studentNumber: users.studentNumber,
      program: users.program,
      level: users.level,
      joinedAt: teamMembers.joinedAt,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(asc(teamMembers.joinedAt));

  const members: TeamMemberView[] = memberRows
    .map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      studentNumber: row.studentNumber,
      program: row.program,
      level: row.level,
      isLeader: row.id === team.leaderId,
      joinedAt: row.joinedAt.toISOString(),
    }))
    // Leader first, then members in join order.
    .sort((a, b) => Number(b.isLeader) - Number(a.isLeader));

  return {
    id: team.id,
    name: team.name,
    leaderId: team.leaderId,
    createdAt: team.createdAt.toISOString(),
    updatedAt: team.updatedAt.toISOString(),
    memberCount: members.length,
    members,
  };
}

/** Pending invitations sent by a team, with the invited student's details. */
async function loadSentInvitations(
  teamId: string,
): Promise<SentInvitationView[]> {
  const { db } = await import("~/db/client");
  const { teamInvitations, users } = await import("~/db/schema");
  const { and, desc, eq } = await import("drizzle-orm");

  const rows = await db
    .select({
      id: teamInvitations.id,
      invitedUserId: teamInvitations.invitedUserId,
      invitedUserName: users.name,
      invitedUserEmail: users.email,
      createdAt: teamInvitations.createdAt,
    })
    .from(teamInvitations)
    .innerJoin(users, eq(teamInvitations.invitedUserId, users.id))
    .where(
      and(
        eq(teamInvitations.teamId, teamId),
        eq(teamInvitations.status, "pending"),
      ),
    )
    .orderBy(desc(teamInvitations.createdAt));

  return rows.map((row) => ({
    id: row.id,
    invitedUserId: row.invitedUserId,
    invitedUserName: row.invitedUserName,
    invitedUserEmail: row.invitedUserEmail,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Create a team for the connected student.
 *
 * The creator becomes the team leader (`teams.leaderId`) and is inserted as
 * the first `team_members` row in the same transaction, so a team always has
 * at least its leader as a member. A student can belong to one team only
 * (enforced by the unique index on `team_members.user_id`).
 */
export const createTeamFn = createServerFn({ method: "POST" })
  .validator(createTeamSchema)
  .handler(async ({ data }): Promise<TeamResult> => {
    const user = await requireTeamPermission("teams:create");
    const { db } = await import("~/db/client");
    const { teams, teamInvitations, teamMembers } = await import("~/db/schema");
    const { and, eq } = await import("drizzle-orm");

    if (await getMembershipTeamId(user.id)) {
      return { ok: false, error: ALREADY_IN_TEAM };
    }

    const teamId = crypto.randomUUID();
    try {
      // better-sqlite3 is a synchronous driver: the transaction callback
      // must be synchronous too (no `await` inside).
      db.transaction((tx) => {
        tx.insert(teams)
          .values({ id: teamId, name: data.name, leaderId: user.id })
          .run();
        tx.insert(teamMembers).values({ teamId, userId: user.id }).run();
        // Creating a team invalidates any pending invitation to join another.
        tx.update(teamInvitations)
          .set({ status: "cancelled", respondedAt: new Date() })
          .where(
            and(
              eq(teamInvitations.invitedUserId, user.id),
              eq(teamInvitations.status, "pending"),
            ),
          )
          .run();
      });
    } catch (error) {
      // Unique index on team_members.user_id: the student joined a team in
      // a concurrent request between the check above and the insert.
      const message = (error as Error).message ?? "";
      if (message.includes("UNIQUE constraint failed")) {
        return { ok: false, error: ALREADY_IN_TEAM };
      }
      throw error;
    }

    const team = await loadTeamView(teamId);
    if (!team) {
      return { ok: false, error: "L'équipe n'a pas pu être créée." };
    }
    return { ok: true, team };
  });

/**
 * The connected student's team, or null when they do not belong to one.
 *
 * The team is derived from the session user only — there is no team id
 * parameter — so a student can only ever read their own team.
 */
export const getMyTeamFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<TeamView | null> => {
    const user = await requireTeamPermission("teams:readOwn");
    const teamId = await getMembershipTeamId(user.id);
    if (!teamId) return null;
    return loadTeamView(teamId);
  },
);

/** Rename the caller's team. Leader only. */
export const renameTeamFn = createServerFn({ method: "POST" })
  .validator(renameTeamSchema)
  .handler(async ({ data }): Promise<TeamResult> => {
    const user = await requireTeamPermission("teams:update");
    const { db } = await import("~/db/client");
    const { teams } = await import("~/db/schema");
    const { eq } = await import("drizzle-orm");

    const team = await getLedTeam(user.id);
    if (!team) return { ok: false, error: LEADER_ONLY };

    await db
      .update(teams)
      .set({ name: data.name, updatedAt: new Date() })
      .where(eq(teams.id, team.id));

    const view = await loadTeamView(team.id);
    if (!view) return { ok: false, error: NOT_IN_TEAM };
    return { ok: true, team: view };
  });

/**
 * Invite an active student who is not in a team yet. Leader only.
 *
 * Re-inviting a student whose previous invitation was declined or cancelled
 * flips the same row back to `pending` (unique index on team + student).
 */
export const inviteStudentFn = createServerFn({ method: "POST" })
  .validator(inviteStudentSchema)
  .handler(async ({ data }): Promise<InvitationsResult> => {
    const user = await requireTeamPermission("teams:invite");
    const { db } = await import("~/db/client");
    const { teamInvitations, teamMembers, users } = await import("~/db/schema");
    const { and, eq } = await import("drizzle-orm");

    const team = await getLedTeam(user.id);
    if (!team) return { ok: false, error: LEADER_ONLY };

    if (data.userId === user.id) {
      return { ok: false, error: "Vous ne pouvez pas vous inviter vous-même." };
    }

    const targetRows = await db
      .select({ id: users.id, role: users.role, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, data.userId))
      .limit(1);
    const target = targetRows[0];
    if (!target || target.role !== "student" || !target.isActive) {
      return { ok: false, error: "Étudiant introuvable." };
    }

    const targetMembership = await db
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(eq(teamMembers.userId, target.id))
      .limit(1);
    if (targetMembership[0]) {
      return { ok: false, error: "Cet étudiant appartient déjà à une équipe." };
    }

    if ((await countMembers(team.id)) >= TEAM_MAX_MEMBERS) {
      return { ok: false, error: TEAM_FULL };
    }

    const existing = await db
      .select()
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.teamId, team.id),
          eq(teamInvitations.invitedUserId, target.id),
        ),
      )
      .limit(1);

    if (existing[0]?.status === "pending") {
      return {
        ok: false,
        error: "Une invitation est déjà en attente pour cet étudiant.",
      };
    }

    if (existing[0]) {
      await db
        .update(teamInvitations)
        .set({
          status: "pending",
          invitedById: user.id,
          createdAt: new Date(),
          respondedAt: null,
        })
        .where(eq(teamInvitations.id, existing[0].id));
    } else {
      await db.insert(teamInvitations).values({
        id: crypto.randomUUID(),
        teamId: team.id,
        invitedUserId: target.id,
        invitedById: user.id,
      });
    }

    return { ok: true, invitations: await loadSentInvitations(team.id) };
  });

/** Cancel a pending invitation sent by the caller's team. Leader only. */
export const cancelInvitationFn = createServerFn({ method: "POST" })
  .validator(cancelInvitationSchema)
  .handler(async ({ data }): Promise<InvitationsResult> => {
    const user = await requireTeamPermission("teams:invite");
    const { db } = await import("~/db/client");
    const { teamInvitations } = await import("~/db/schema");
    const { eq } = await import("drizzle-orm");

    const team = await getLedTeam(user.id);
    if (!team) return { ok: false, error: LEADER_ONLY };

    const rows = await db
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.id, data.invitationId))
      .limit(1);
    const invitation = rows[0];
    if (!invitation || invitation.teamId !== team.id) {
      return { ok: false, error: "Invitation introuvable." };
    }
    if (invitation.status !== "pending") {
      return { ok: false, error: "Cette invitation n'est plus en attente." };
    }

    await db
      .update(teamInvitations)
      .set({ status: "cancelled", respondedAt: new Date() })
      .where(eq(teamInvitations.id, invitation.id));

    return { ok: true, invitations: await loadSentInvitations(team.id) };
  });

/**
 * Accept or decline an invitation addressed to the connected student.
 *
 * Accepting adds the student to the team (one team per student, team size
 * capped by `TEAM_MAX_MEMBERS`) and cancels their other pending invitations.
 */
export const respondInvitationFn = createServerFn({ method: "POST" })
  .validator(respondInvitationSchema)
  .handler(async ({ data }): Promise<RespondInvitationResult> => {
    const user = await requireTeamPermission("teams:respondInvitation");
    const { db } = await import("~/db/client");
    const { teams, teamInvitations, teamMembers } = await import("~/db/schema");
    const { and, eq } = await import("drizzle-orm");

    const rows = await db
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.id, data.invitationId))
      .limit(1);
    const invitation = rows[0];
    if (!invitation || invitation.invitedUserId !== user.id) {
      return { ok: false, error: "Invitation introuvable." };
    }
    if (invitation.status !== "pending") {
      return { ok: false, error: "Cette invitation n'est plus valide." };
    }

    if (!data.accept) {
      await db
        .update(teamInvitations)
        .set({ status: "declined", respondedAt: new Date() })
        .where(eq(teamInvitations.id, invitation.id));
      return { ok: true, accepted: false, team: null };
    }

    if (await getMembershipTeamId(user.id)) {
      return { ok: false, error: ALREADY_IN_TEAM };
    }

    const teamRows = await db
      .select()
      .from(teams)
      .where(eq(teams.id, invitation.teamId))
      .limit(1);
    const team = teamRows[0];
    if (!team) return { ok: false, error: "Cette équipe n'existe plus." };

    if ((await countMembers(team.id)) >= TEAM_MAX_MEMBERS) {
      return { ok: false, error: TEAM_FULL };
    }

    try {
      db.transaction((tx) => {
        tx.insert(teamMembers).values({ teamId: team.id, userId: user.id }).run();
        tx.update(teamInvitations)
          .set({ status: "accepted", respondedAt: new Date() })
          .where(eq(teamInvitations.id, invitation.id))
          .run();
        // Joining a team invalidates every other pending invitation.
        tx.update(teamInvitations)
          .set({ status: "cancelled", respondedAt: new Date() })
          .where(
            and(
              eq(teamInvitations.invitedUserId, user.id),
              eq(teamInvitations.status, "pending"),
            ),
          )
          .run();
      });
    } catch (error) {
      const message = (error as Error).message ?? "";
      if (message.includes("UNIQUE constraint failed")) {
        return { ok: false, error: ALREADY_IN_TEAM };
      }
      throw error;
    }

    return { ok: true, accepted: true, team: await loadTeamView(team.id) };
  });

/**
 * Remove a member from the caller's team. Leader only, and never the leader
 * themselves (a team always keeps its leader).
 */
export const removeMemberFn = createServerFn({ method: "POST" })
  .validator(removeMemberSchema)
  .handler(async ({ data }): Promise<TeamResult> => {
    const user = await requireTeamPermission("teams:removeMember");
    const { db } = await import("~/db/client");
    const { teamMembers } = await import("~/db/schema");
    const { and, eq } = await import("drizzle-orm");

    const team = await getLedTeam(user.id);
    if (!team) return { ok: false, error: LEADER_ONLY };

    if (data.userId === user.id) {
      return {
        ok: false,
        error: "Le chef d'équipe ne peut pas se retirer lui-même.",
      };
    }

    const membership = await db
      .select({ userId: teamMembers.userId })
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.teamId, team.id),
          eq(teamMembers.userId, data.userId),
        ),
      )
      .limit(1);
    if (!membership[0]) {
      return {
        ok: false,
        error: "Cet étudiant n'est pas membre de votre équipe.",
      };
    }

    await db
      .delete(teamMembers)
      .where(
        and(
          eq(teamMembers.teamId, team.id),
          eq(teamMembers.userId, data.userId),
        ),
      );

    const view = await loadTeamView(team.id);
    if (!view) return { ok: false, error: NOT_IN_TEAM };
    return { ok: true, team: view };
  });

/** Pending invitations addressed to the connected student. */
export const getMyInvitationsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ReceivedInvitationView[]> => {
    const user = await requireTeamPermission("teams:readOwn");
    const { db } = await import("~/db/client");
    const { teamInvitations, teams, users } = await import("~/db/schema");
    const { and, desc, eq } = await import("drizzle-orm");

    const rows = await db
      .select({
        id: teamInvitations.id,
        teamId: teamInvitations.teamId,
        teamName: teams.name,
        leaderName: users.name,
        createdAt: teamInvitations.createdAt,
      })
      .from(teamInvitations)
      .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
      .innerJoin(users, eq(teams.leaderId, users.id))
      .where(
        and(
          eq(teamInvitations.invitedUserId, user.id),
          eq(teamInvitations.status, "pending"),
        ),
      )
      .orderBy(desc(teamInvitations.createdAt));

    return rows.map((row) => ({
      id: row.id,
      teamId: row.teamId,
      teamName: row.teamName,
      leaderName: row.leaderName,
      createdAt: row.createdAt.toISOString(),
    }));
  },
);

/** Pending invitations sent by the caller's team. Leader only. */
export const getSentInvitationsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<SentInvitationView[]> => {
    const user = await requireTeamPermission("teams:invite");
    const team = await getLedTeam(user.id);
    if (!team) return [];
    return loadSentInvitations(team.id);
  },
);

/**
 * Search students who can be invited to the caller's team: active students
 * not in a team yet, matching name/email/matricule. Leader only.
 */
export const searchStudentsFn = createServerFn({ method: "POST" })
  .validator(searchStudentsSchema)
  .handler(async ({ data }): Promise<StudentCandidate[]> => {
    const user = await requireTeamPermission("teams:invite");
    const { db } = await import("~/db/client");
    const { teamInvitations, teamMembers, users } = await import("~/db/schema");
    const { and, eq, isNull, like, ne, or } = await import("drizzle-orm");

    const team = await getLedTeam(user.id);
    if (!team) return [];

    const query = data.query.trim();
    if (query.length === 0) return [];

    const pattern = `%${query}%`;
    const rows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        studentNumber: users.studentNumber,
        program: users.program,
        level: users.level,
      })
      .from(users)
      .leftJoin(teamMembers, eq(teamMembers.userId, users.id))
      .where(
        and(
          eq(users.role, "student"),
          eq(users.isActive, true),
          ne(users.id, user.id),
          isNull(teamMembers.userId),
          or(
            like(users.name, pattern),
            like(users.email, pattern),
            like(users.studentNumber, pattern),
          ),
        ),
      )
      .limit(20);

    // Hide students who already have a pending invitation from this team.
    const pending = await db
      .select({ userId: teamInvitations.invitedUserId })
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.teamId, team.id),
          eq(teamInvitations.status, "pending"),
        ),
      );
    const pendingIds = new Set(pending.map((row) => row.userId));

    return rows.filter((row) => !pendingIds.has(row.id));
  });
