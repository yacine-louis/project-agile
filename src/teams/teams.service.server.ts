import { and, asc, desc, eq, ne } from "drizzle-orm";
import { ForbiddenError, assertPermission } from "~/auth/authorize.server";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import { teamInvitations, teamMembers, teams, users } from "~/db/schema";
import { applications, assignments, subjects } from "~/db/schema";
import { notifyUsersSync } from "~/notifications/notifications.service.server";
import {
  TEAM_MAX_MEMBERS,
  type InvitationMutationResult,
  type StudentCandidateDTO,
  type TeamDTO,
  type TeamDeletionResult,
  type TeamInvitationDTO,
  type TeamMemberDTO,
  type TeamMutationResult,
  type TeamOverview,
} from "./team.constants";
import {
  checkInvitationEligibility,
  checkInvitationResponse,
  checkTeamDeletion,
  isTeamComplete,
  normalizeTeamName,
} from "./teams.logic";
import type {
  CancelInvitationInput,
  CreateTeamInput,
  DeleteTeamInput,
  InviteStudentInput,
  RenameTeamInput,
  RespondInvitationInput,
} from "./teams.schemas";

/**
 * Module 3 — team constitution data access + business rules.
 *
 * Every exported function enforces authorization itself via
 * `assertPermission` / ownership checks, so it is safe even when called
 * directly (tests, future callers). The server-function wrappers in
 * `teams.functions.ts` additionally resolve the session user through
 * `requirePermission`.
 *
 * Write operations that must stay consistent (create team, invite,
 * respond to an invitation) run inside a synchronous `better-sqlite3`
 * transaction: the checks and the writes are atomic, so two simultaneous
 * requests can never both add a third member to the same binôme.
 *
 * Functions take the DB handle as a parameter so tests can run them
 * against an in-memory SQLite database seeded from the real migrations.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

function toIso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

function findMembershipSync(
  tx: Tx,
  userId: string,
): { teamId: string; role: "leader" | "member" } | undefined {
  return tx
    .select({ teamId: teamMembers.teamId, role: teamMembers.role })
    .from(teamMembers)
    .where(eq(teamMembers.userId, userId))
    .get();
}

function fetchTeamSync(tx: Tx, teamId: string): TeamDTO | null {
  const team = tx.select().from(teams).where(eq(teams.id, teamId)).get();
  if (!team) return null;
  const rows = tx
    .select({
      userId: teamMembers.userId,
      role: teamMembers.role,
      joinedAt: teamMembers.joinedAt,
      name: users.name,
      email: users.email,
      studentNumber: users.studentNumber,
      program: users.program,
      level: users.level,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(asc(teamMembers.joinedAt))
    .all();
  const members: TeamMemberDTO[] = rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    email: row.email,
    studentNumber: row.studentNumber,
    program: row.program,
    level: row.level,
    role: row.role,
    joinedAt: row.joinedAt.toISOString(),
  }));
  const leader = members.find((member) => member.role === "leader");
  return {
    id: team.id,
    name: team.name,
    leaderId: team.createdBy,
    leaderName: leader?.name ?? members[0]?.name ?? "",
    createdAt: team.createdAt.toISOString(),
    members,
    memberCount: members.length,
    maxMembers: TEAM_MAX_MEMBERS,
    isComplete: isTeamComplete(members.length),
  };
}

interface InvitationRow {
  id: string;
  teamId: string;
  teamName: string;
  inviterId: string;
  inviteeId: string;
  status: TeamInvitationDTO["status"];
  createdAt: Date;
  respondedAt: Date | null;
}

const invitationColumns = {
  id: teamInvitations.id,
  teamId: teamInvitations.teamId,
  teamName: teams.name,
  inviterId: teamInvitations.inviterId,
  inviteeId: teamInvitations.inviteeId,
  status: teamInvitations.status,
  createdAt: teamInvitations.createdAt,
  respondedAt: teamInvitations.respondedAt,
} as const;

function mapInvitationsSync(
  tx: Tx,
  rows: readonly InvitationRow[],
): TeamInvitationDTO[] {
  const ids = Array.from(
    new Set(rows.flatMap((row) => [row.inviterId, row.inviteeId])),
  );
  const people = new Map<string, { name: string; email: string }>();
  for (const id of ids) {
    const person = tx
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, id))
      .get();
    if (person) people.set(id, person);
  }
  return rows.map((row) => ({
    id: row.id,
    teamId: row.teamId,
    teamName: row.teamName,
    inviterId: row.inviterId,
    inviterName: people.get(row.inviterId)?.name ?? "",
    inviteeId: row.inviteeId,
    inviteeName: people.get(row.inviteeId)?.name ?? "",
    inviteeEmail: people.get(row.inviteeId)?.email ?? "",
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    respondedAt: toIso(row.respondedAt),
  }));
}

function fetchInvitationSync(tx: Tx, invitationId: string): TeamInvitationDTO | null {
  const row = tx
    .select(invitationColumns)
    .from(teamInvitations)
    .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
    .where(eq(teamInvitations.id, invitationId))
    .get();
  if (!row) return null;
  return mapInvitationsSync(tx, [row])[0] ?? null;
}

/**
 * A student creates a team (binôme) and becomes its leader/first member.
 * A student who already belongs to a team is refused — the UNIQUE index on
 * `team_members.user_id` guarantees it at the database level too.
 */
export async function createTeam(
  db: DB,
  actor: PublicUser | null,
  input: CreateTeamInput,
): Promise<TeamMutationResult> {
  const user = assertPermission(actor, "teams:create");
  return db.transaction((tx): TeamMutationResult => {
    const membership = findMembershipSync(tx, user.id);
    if (membership) {
      return {
        ok: false,
        error:
          "Vous faites déjà partie d'une équipe : un étudiant ne peut appartenir qu'à une seule équipe.",
      };
    }
    const now = new Date();
    const teamId = crypto.randomUUID();
    tx.insert(teams)
      .values({
        id: teamId,
        name: normalizeTeamName(input.name),
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    tx.insert(teamMembers)
      .values({
        teamId,
        userId: user.id,
        role: "leader",
        joinedAt: now,
      })
      .run();
    const team = fetchTeamSync(tx, teamId);
    if (!team) {
      return { ok: false, error: "Équipe introuvable après création." };
    }
    return { ok: true, team };
  });
}

/**
 * The team leader renames their team. Any other member, and any student
 * outside the team, is refused with a 403 (`ForbiddenError`).
 *
 * Renaming stays possible even when the team is already assigned to a
 * subject: it does not affect the assignment itself.
 */
export async function renameTeam(
  db: DB,
  actor: PublicUser | null,
  input: RenameTeamInput,
): Promise<TeamMutationResult> {
  const user = assertPermission(actor, "teams:create");
  return db.transaction((tx): TeamMutationResult => {
    const team = tx.select().from(teams).where(eq(teams.id, input.teamId)).get();
    if (!team) return { ok: false, error: "Équipe introuvable." };

    const membership = findMembershipSync(tx, user.id);
    if (!membership || membership.teamId !== team.id) {
      throw new ForbiddenError(
        "Vous ne faites pas partie de cette équipe : seul un de ses membres peut la modifier.",
      );
    }
    if (membership.role !== "leader") {
      throw new ForbiddenError(
        "Seul le chef d'équipe peut modifier le nom de l'équipe.",
      );
    }

    const name = normalizeTeamName(input.name);
    if (name !== team.name) {
      tx.update(teams)
        .set({ name, updatedAt: new Date() })
        .where(eq(teams.id, team.id))
        .run();
    }

    const updated = fetchTeamSync(tx, team.id);
    if (!updated) return { ok: false, error: "Équipe introuvable." };
    return { ok: true, team: updated };
  });
}

/**
 * The team leader permanently deletes their team (and, by cascade, its
 * memberships, invitations and candidatures).
 *
 * Refused when the team is already assigned to a subject: the assignment
 * is a commitment managed by the PFE manager, and deleting the team would
 * silently free a place on the subject. Everything happens in a single
 * transaction so a concurrent assignment cannot slip in between the check
 * and the delete.
 */
export async function deleteTeam(
  db: DB,
  actor: PublicUser | null,
  input: DeleteTeamInput,
): Promise<TeamDeletionResult> {
  const user = assertPermission(actor, "teams:create");
  return db.transaction((tx): TeamDeletionResult => {
    const team = tx.select().from(teams).where(eq(teams.id, input.teamId)).get();
    if (!team) return { ok: false, error: "Équipe introuvable." };

    const membership = findMembershipSync(tx, user.id);
    if (!membership || membership.teamId !== team.id) {
      throw new ForbiddenError(
        "Vous ne faites pas partie de cette équipe : seul un de ses membres peut la supprimer.",
      );
    }
    if (membership.role !== "leader") {
      throw new ForbiddenError(
        "Seul le chef d'équipe peut supprimer l'équipe.",
      );
    }

    const assignment = tx
      .select({ id: assignments.id, subjectTitle: subjects.title })
      .from(assignments)
      .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
      .where(eq(assignments.teamId, team.id))
      .get();
    const check = checkTeamDeletion({
      hasAssignment: Boolean(assignment),
      assignedSubjectTitle: assignment?.subjectTitle ?? null,
    });
    if (!check.ok) return { ok: false, error: check.reason };

    // Explicit deletes (the foreign keys also cascade) so the intent is
    // readable and the operation does not depend on the pragma.
    tx.delete(teamInvitations)
      .where(eq(teamInvitations.teamId, team.id))
      .run();
    tx.delete(applications).where(eq(applications.teamId, team.id)).run();
    tx.delete(teamMembers).where(eq(teamMembers.teamId, team.id)).run();
    tx.delete(teams).where(eq(teams.id, team.id)).run();

    return { ok: true, teamId: team.id };
  });
}

/**
 * Everything the "Mon équipe" page needs for the connected student: their
 * team (with members), the invitations their team sent, and the
 * invitations they received from other teams.
 */
export async function getTeamOverview(
  db: DB,
  actor: PublicUser | null,
): Promise<TeamOverview> {
  const user = assertPermission(actor, "teams:create");

  const membership = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, user.id))
    .limit(1);
  const teamId = membership[0]?.teamId ?? null;

  const team = teamId
    ? db.transaction((tx) => fetchTeamSync(tx, teamId))
    : null;

  const sentRows = teamId
    ? await db
        .select(invitationColumns)
        .from(teamInvitations)
        .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
        .where(eq(teamInvitations.teamId, teamId))
        .orderBy(desc(teamInvitations.createdAt))
    : [];

  const receivedRows = await db
    .select(invitationColumns)
    .from(teamInvitations)
    .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
    .where(eq(teamInvitations.inviteeId, user.id))
    .orderBy(desc(teamInvitations.createdAt));

  const invitations = db.transaction((tx) =>
    mapInvitationsSync(tx, [...sentRows, ...receivedRows]),
  );
  const sentCount = sentRows.length;

  return {
    team,
    sentInvitations: invitations.slice(0, sentCount),
    receivedInvitations: invitations.slice(sentCount),
  };
}

/**
 * A team member invites another student to join the binôme. Refused when
 * the team is complete, when the invitee is not an active student, when
 * the invitee already belongs to a team, or when a pending invitation
 * already exists for the same team + invitee.
 */
export async function inviteStudent(
  db: DB,
  actor: PublicUser | null,
  input: InviteStudentInput,
): Promise<InvitationMutationResult> {
  const user = assertPermission(actor, "teams:invite");
  return db.transaction((tx): InvitationMutationResult => {
    const membership = findMembershipSync(tx, user.id);
    if (!membership || membership.teamId !== input.teamId) {
      throw new ForbiddenError(
        "Vous ne faites pas partie de cette équipe : seul un de ses membres peut inviter un étudiant.",
      );
    }
    const team = fetchTeamSync(tx, input.teamId);
    if (!team) return { ok: false, error: "Équipe introuvable." };

    const invitee = tx
      .select({
        id: users.id,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, input.inviteeId))
      .get();
    if (!invitee) return { ok: false, error: "Étudiant introuvable." };

    const inviteeMembership = findMembershipSync(tx, invitee.id);
    const pending = tx
      .select({ id: teamInvitations.id })
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.teamId, team.id),
          eq(teamInvitations.inviteeId, invitee.id),
          eq(teamInvitations.status, "pending"),
        ),
      )
      .get();

    const check = checkInvitationEligibility({
      memberCount: team.memberCount,
      inviteeIsSelf: invitee.id === user.id,
      inviteeIsStudent: invitee.role === "student",
      inviteeIsActive: invitee.isActive,
      inviteeHasTeam: Boolean(inviteeMembership),
      inviteeIsMember: inviteeMembership?.teamId === team.id,
      pendingInvitationExists: Boolean(pending),
    });
    if (!check.ok) return { ok: false, error: check.reason };

    const now = new Date();
    const invitationId = crypto.randomUUID();
    tx.insert(teamInvitations)
      .values({
        id: invitationId,
        teamId: team.id,
        inviterId: user.id,
        inviteeId: invitee.id,
        status: "pending",
        createdAt: now,
      })
      .run();

    const invitation = fetchInvitationSync(tx, invitationId);
    if (!invitation) {
      return { ok: false, error: "Invitation introuvable après création." };
    }
    notifyUsersSync(
      tx,
      [invitee.id],
      {
        type: "invitation_received",
        title: `Invitation d'équipe : ${team.name}`,
        body: `${user.name} vous invite à rejoindre l'équipe « ${team.name} » pour un PFE.`,
        link: "/dashboard/my-team",
      },
      now,
    );
    return { ok: true, invitation };
  });
}

/**
 * The invited student accepts or rejects the invitation. Only the invitee
 * can respond. Accepting joins the team (and cancels the student's other
 * pending invitations, since a student belongs to a single team).
 */
export async function respondToInvitation(
  db: DB,
  actor: PublicUser | null,
  input: RespondInvitationInput,
): Promise<InvitationMutationResult> {
  const user = assertPermission(actor, "teams:invite");
  return db.transaction((tx): InvitationMutationResult => {
    const invitation = tx
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.id, input.invitationId))
      .get();
    if (!invitation) return { ok: false, error: "Invitation introuvable." };
    if (invitation.inviteeId !== user.id) {
      throw new ForbiddenError(
        "Cette invitation ne vous est pas adressée : seul l'étudiant invité peut y répondre.",
      );
    }
    const team = fetchTeamSync(tx, invitation.teamId);
    if (!team) return { ok: false, error: "Équipe introuvable." };

    const membership = findMembershipSync(tx, user.id);
    const check = checkInvitationResponse({
      status: invitation.status,
      inviteeHasTeam: Boolean(membership),
      teamMemberCount: team.memberCount,
    });
    if (!check.ok) return { ok: false, error: check.reason };

    const now = new Date();
    if (input.decision === "accepted") {
      tx.insert(teamMembers)
        .values({
          teamId: invitation.teamId,
          userId: user.id,
          role: "member",
          joinedAt: now,
        })
        .run();
      tx.update(teamInvitations)
        .set({ status: "cancelled", respondedAt: now })
        .where(
          and(
            eq(teamInvitations.inviteeId, user.id),
            eq(teamInvitations.status, "pending"),
            ne(teamInvitations.id, invitation.id),
          ),
        )
        .run();
      tx.update(teams)
        .set({ updatedAt: now })
        .where(eq(teams.id, invitation.teamId))
        .run();
    }

    tx.update(teamInvitations)
      .set({ status: input.decision, respondedAt: now })
      .where(eq(teamInvitations.id, invitation.id))
      .run();

    const updated = fetchInvitationSync(tx, invitation.id);
    if (!updated) return { ok: false, error: "Invitation introuvable." };
    const accepted = input.decision === "accepted";
    notifyUsersSync(
      tx,
      [invitation.inviterId],
      {
        type: "invitation_response",
        title: `${accepted ? "Invitation acceptée" : "Invitation refusée"} : ${team.name}`,
        body: accepted
          ? `${user.name} a accepté votre invitation à rejoindre l'équipe « ${team.name} ».`
          : `${user.name} a refusé votre invitation à rejoindre l'équipe « ${team.name} ».`,
        link: "/dashboard/my-team",
      },
      now,
    );
    return { ok: true, invitation: updated };
  });
}

/** A team member withdraws a pending invitation they no longer want. */
export async function cancelInvitation(
  db: DB,
  actor: PublicUser | null,
  input: CancelInvitationInput,
): Promise<InvitationMutationResult> {
  const user = assertPermission(actor, "teams:invite");
  return db.transaction((tx): InvitationMutationResult => {
    const invitation = tx
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.id, input.invitationId))
      .get();
    if (!invitation) return { ok: false, error: "Invitation introuvable." };
    const membership = findMembershipSync(tx, user.id);
    if (!membership || membership.teamId !== invitation.teamId) {
      throw new ForbiddenError(
        "Vous ne faites pas partie de cette équipe : seul un de ses membres peut annuler l'invitation.",
      );
    }
    if (invitation.status !== "pending") {
      return { ok: false, error: "Cette invitation a déjà été traitée." };
    }
    const now = new Date();
    tx.update(teamInvitations)
      .set({ status: "cancelled", respondedAt: now })
      .where(eq(teamInvitations.id, invitation.id))
      .run();
    const updated = fetchInvitationSync(tx, invitation.id);
    if (!updated) return { ok: false, error: "Invitation introuvable." };
    return { ok: true, invitation: updated };
  });
}

/**
 * Active student accounts that can be invited (the connected student
 * excluded). Returns only the minimal public directory fields — never
 * credentials or administrative data.
 */
export async function listStudentCandidates(
  db: DB,
  actor: PublicUser | null,
): Promise<StudentCandidateDTO[]> {
  const user = assertPermission(actor, "teams:invite");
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
    .where(
      and(
        eq(users.role, "student"),
        eq(users.isActive, true),
        ne(users.id, user.id),
      ),
    )
    .orderBy(asc(users.name));
  return rows;
}
