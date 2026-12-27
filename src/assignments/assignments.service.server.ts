import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { assertPermission } from "~/auth/authorize.server";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  assignments,
  subjects,
  teamMembers,
  teams,
  users,
} from "~/db/schema";
import { notifyUsersSync } from "~/notifications/notifications.service.server";
import {
  SUPERVISOR_ROLES,
  type AssignmentDTO,
  type AssignmentMemberDTO,
  type AssignmentMutationResult,
  type SupervisorCandidateDTO,
} from "./assignment.constants";
import {
  checkSupervisorAssignment,
  checkSupervisorRemoval,
  deriveAssignmentStatus,
} from "./assignments.logic";
import type {
  AssignSupervisorInput,
  RemoveSupervisorInput,
} from "./assignments.schemas";

/**
 * Module 3 — affectation data access + business rules.
 *
 * Every exported function enforces authorization itself (`assignments:manage`
 * for managing assignments, `applications:readOwn` for a student reading
 * their own team's assignment). Write operations run inside a synchronous
 * `better-sqlite3` transaction so conflict checks and writes are atomic.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

interface AssignmentRow {
  id: string;
  teamId: string;
  teamName: string;
  subjectId: string;
  subjectTitle: string;
  subjectDomain: string;
  subjectSpecialization: string;
  applicationId: string;
  supervisorId: string | null;
  assignedBy: string;
  assignedAt: Date;
  supervisorAssignedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const assignmentColumns = {
  id: assignments.id,
  teamId: assignments.teamId,
  teamName: teams.name,
  subjectId: assignments.subjectId,
  subjectTitle: subjects.title,
  subjectDomain: subjects.domain,
  subjectSpecialization: subjects.specialization,
  applicationId: assignments.applicationId,
  supervisorId: assignments.supervisorId,
  assignedBy: assignments.assignedBy,
  assignedAt: assignments.assignedAt,
  supervisorAssignedAt: assignments.supervisorAssignedAt,
  createdAt: assignments.createdAt,
  updatedAt: assignments.updatedAt,
} as const;

function mapAssignmentsSync(
  tx: Tx,
  rows: readonly AssignmentRow[],
): AssignmentDTO[] {
  if (rows.length === 0) return [];

  const teamIds = Array.from(new Set(rows.map((row) => row.teamId)));
  const memberRows = tx
    .select({
      teamId: teamMembers.teamId,
      userId: teamMembers.userId,
      name: users.name,
      email: users.email,
      studentNumber: users.studentNumber,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .where(inArray(teamMembers.teamId, teamIds))
    .orderBy(asc(teamMembers.joinedAt))
    .all();
  const membersByTeam = new Map<string, AssignmentMemberDTO[]>();
  for (const row of memberRows) {
    const list = membersByTeam.get(row.teamId) ?? [];
    list.push({
      userId: row.userId,
      name: row.name,
      email: row.email,
      studentNumber: row.studentNumber,
    });
    membersByTeam.set(row.teamId, list);
  }

  const userIds = Array.from(
    new Set(
      rows.flatMap((row) =>
        row.supervisorId
          ? [row.assignedBy, row.supervisorId]
          : [row.assignedBy],
      ),
    ),
  );
  const people = tx
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(inArray(users.id, userIds))
    .all();
  const peopleById = new Map(people.map((person) => [person.id, person]));

  return rows.map((row) => {
    const supervisor = row.supervisorId
      ? peopleById.get(row.supervisorId)
      : undefined;
    return {
      id: row.id,
      teamId: row.teamId,
      teamName: row.teamName,
      members: membersByTeam.get(row.teamId) ?? [],
      subjectId: row.subjectId,
      subjectTitle: row.subjectTitle,
      subjectDomain: row.subjectDomain,
      subjectSpecialization: row.subjectSpecialization,
      applicationId: row.applicationId,
      supervisorId: row.supervisorId,
      supervisorName: supervisor?.name ?? null,
      supervisorEmail: supervisor?.email ?? null,
      status: deriveAssignmentStatus(row.supervisorId),
      assignedBy: row.assignedBy,
      assignedByName: peopleById.get(row.assignedBy)?.name ?? "",
      assignedAt: row.assignedAt.toISOString(),
      supervisorAssignedAt: row.supervisorAssignedAt
        ? row.supervisorAssignedAt.toISOString()
        : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

function fetchAssignmentSync(tx: Tx, assignmentId: string): AssignmentDTO | null {
  const row = tx
    .select(assignmentColumns)
    .from(assignments)
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .where(eq(assignments.id, assignmentId))
    .get();
  if (!row) return null;
  return mapAssignmentsSync(tx, [row])[0] ?? null;
}

/** Every assignment (team + subject + supervisor + status) for the manager. */
export async function listAssignments(
  db: DB,
  actor: PublicUser | null,
): Promise<AssignmentDTO[]> {
  assertPermission(actor, "assignments:manage");
  const rows = await db
    .select(assignmentColumns)
    .from(assignments)
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .orderBy(desc(assignments.assignedAt));
  return db.transaction((tx) => mapAssignmentsSync(tx, rows));
}

/**
 * The connected student's team assignment (if the team's application was
 * accepted). Returns `null` when the student has no team or no assignment.
 */
export async function getOwnAssignment(
  db: DB,
  actor: PublicUser | null,
): Promise<AssignmentDTO | null> {
  const user = assertPermission(actor, "applications:readOwn");
  const membership = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, user.id))
    .limit(1);
  const teamId = membership[0]?.teamId;
  if (!teamId) return null;

  const rows = await db
    .select(assignmentColumns)
    .from(assignments)
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .where(eq(assignments.teamId, teamId))
    .limit(1);
  if (rows.length === 0) return null;
  return db.transaction((tx) => mapAssignmentsSync(tx, rows)[0] ?? null);
}

/** Active teacher/supervisor accounts that can be assigned to a project. */
export async function listSupervisorCandidates(
  db: DB,
  actor: PublicUser | null,
): Promise<SupervisorCandidateDTO[]> {
  assertPermission(actor, "assignments:manage");
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      department: users.department,
      specialty: users.specialty,
    })
    .from(users)
    .where(
      and(
        eq(users.isActive, true),
        inArray(users.role, [...SUPERVISOR_ROLES]),
      ),
    )
    .orderBy(asc(users.name));
  return rows;
}

/**
 * Assign a supervisor (encadrant) to an assignment. Refused when the
 * assignment already has a supervisor, or when the target account is not an
 * active teacher/supervisor. The assignment then becomes `active`.
 */
export async function assignSupervisor(
  db: DB,
  actor: PublicUser | null,
  input: AssignSupervisorInput,
): Promise<AssignmentMutationResult> {
  const manager = assertPermission(actor, "assignments:manage");
  return db.transaction((tx): AssignmentMutationResult => {
    const assignment = tx
      .select({
        id: assignments.id,
        supervisorId: assignments.supervisorId,
      })
      .from(assignments)
      .where(eq(assignments.id, input.assignmentId))
      .get();

    const supervisor = tx
      .select({
        id: users.id,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, input.supervisorId))
      .get();

    const check = checkSupervisorAssignment({
      assignmentExists: Boolean(assignment),
      currentSupervisorId: assignment?.supervisorId ?? null,
      supervisorExists: Boolean(supervisor),
      supervisorIsActive: supervisor?.isActive ?? false,
      supervisorRole: supervisor?.role ?? "",
    });
    if (!check.ok) return { ok: false, error: check.reason };
    if (!assignment) return { ok: false, error: "Affectation introuvable." };

    const now = new Date();
    tx.update(assignments)
      .set({
        supervisorId: input.supervisorId,
        supervisorAssignedAt: now,
        updatedAt: now,
      })
      .where(eq(assignments.id, assignment.id))
      .run();

    const updated = fetchAssignmentSync(tx, assignment.id);
    if (!updated) return { ok: false, error: "Affectation introuvable." };
    notifyUsersSync(
      tx,
      [updated.supervisorId],
      {
        type: "supervisor_assigned",
        title: `Encadrement assigné : ${updated.subjectTitle}`,
        body: `Vous êtes encadrant du projet « ${updated.subjectTitle} » de l'équipe « ${updated.teamName} ».`,
        link: "/dashboard/projects",
      },
      now,
    );
    notifyUsersSync(
      tx,
      updated.members.map((member) => member.userId),
      {
        type: "supervisor_assigned",
        title: `Encadrant affecté : ${updated.subjectTitle}`,
        body: `L'encadrant du projet « ${updated.subjectTitle} » a été affecté${
          updated.supervisorName ? ` : ${updated.supervisorName}` : ""
        }.`,
        link: "/dashboard/projects",
      },
      now,
    );
    return { ok: true, assignment: updated };
  });
}

/**
 * Remove the supervisor currently assigned to an assignment, which returns
 * to `awaiting_supervisor`. Used to resolve a supervisor conflict before
 * assigning a different encadrant.
 */
export async function removeSupervisor(
  db: DB,
  actor: PublicUser | null,
  input: RemoveSupervisorInput,
): Promise<AssignmentMutationResult> {
  assertPermission(actor, "assignments:manage");
  return db.transaction((tx): AssignmentMutationResult => {
    const assignment = tx
      .select({
        id: assignments.id,
        supervisorId: assignments.supervisorId,
      })
      .from(assignments)
      .where(eq(assignments.id, input.assignmentId))
      .get();

    if (!assignment) return { ok: false, error: "Affectation introuvable." };
    const check = checkSupervisorRemoval(assignment.supervisorId);
    if (!check.ok) return { ok: false, error: check.reason };

    const now = new Date();
    tx.update(assignments)
      .set({
        supervisorId: null,
        supervisorAssignedAt: null,
        updatedAt: now,
      })
      .where(eq(assignments.id, assignment.id))
      .run();

    const updated = fetchAssignmentSync(tx, assignment.id);
    if (!updated) return { ok: false, error: "Affectation introuvable." };
    return { ok: true, assignment: updated };
  });
}
