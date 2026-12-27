import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import {
  ForbiddenError,
  UnauthorizedError,
  assertCanManageOwnSubject,
  assertPermission,
} from "~/auth/authorize.server";
import { hasPermission } from "~/auth/permissions";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  applications,
  assignments,
  subjects,
  teamMembers,
  teams,
  users,
} from "~/db/schema";
import { notifyUsersSync } from "~/notifications/notifications.service.server";
import {
  type ApplicationDTO,
  type ApplicationMutationResult,
  type ApplicationStatus,
  type ApplicationTeamMemberDTO,
} from "./application.constants";
import {
  checkApplicationEligibility,
  checkApplicationReview,
  normalizeApplicationMessage,
} from "./applications.logic";
import type {
  ApplyToSubjectInput,
  ReviewApplicationInput,
} from "./applications.schemas";

/**
 * Module 3 — candidature data access + business rules.
 *
 * Every exported function enforces authorization itself so it is safe even
 * when called directly (tests, future callers). The server-function wrappers
 * in `applications.functions.ts` additionally resolve the session user
 * through `requirePermission`.
 *
 * Submitting and reviewing an application run inside a synchronous
 * `better-sqlite3` transaction: the eligibility/conflict checks and the
 * writes are atomic, so two simultaneous requests can never allocate the
 * same place twice or assign two subjects to the same team.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

interface ApplicationRow {
  id: string;
  teamId: string;
  teamName: string;
  subjectId: string;
  subjectTitle: string;
  subjectDomain: string;
  subjectSpecialization: string;
  subjectSupervisorName: string;
  subjectAvailablePlaces: number;
  submittedBy: string;
  status: ApplicationStatus;
  message: string;
  decisionBy: string | null;
  decisionAt: Date | null;
  decisionComment: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const applicationColumns = {
  id: applications.id,
  teamId: applications.teamId,
  teamName: teams.name,
  subjectId: applications.subjectId,
  subjectTitle: subjects.title,
  subjectDomain: subjects.domain,
  subjectSpecialization: subjects.specialization,
  subjectSupervisorName: subjects.supervisorName,
  subjectAvailablePlaces: subjects.availablePlaces,
  submittedBy: applications.submittedBy,
  status: applications.status,
  message: applications.message,
  decisionBy: applications.decisionBy,
  decisionAt: applications.decisionAt,
  decisionComment: applications.decisionComment,
  createdAt: applications.createdAt,
  updatedAt: applications.updatedAt,
} as const;

function mapApplicationsSync(
  tx: Tx,
  rows: readonly ApplicationRow[],
): ApplicationDTO[] {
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
  const membersByTeam = new Map<string, ApplicationTeamMemberDTO[]>();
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
        row.decisionBy ? [row.submittedBy, row.decisionBy] : [row.submittedBy],
      ),
    ),
  );
  const namesById = new Map<string, string>();
  const people = tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, userIds))
    .all();
  for (const person of people) namesById.set(person.id, person.name);

  return rows.map((row) => ({
    id: row.id,
    teamId: row.teamId,
    teamName: row.teamName,
    teamMembers: membersByTeam.get(row.teamId) ?? [],
    subjectId: row.subjectId,
    subjectTitle: row.subjectTitle,
    subjectDomain: row.subjectDomain,
    subjectSpecialization: row.subjectSpecialization,
    subjectSupervisorName: row.subjectSupervisorName,
    subjectAvailablePlaces: row.subjectAvailablePlaces,
    submittedBy: row.submittedBy,
    submittedByName: namesById.get(row.submittedBy) ?? "",
    status: row.status,
    message: row.message,
    decisionBy: row.decisionBy,
    decisionByName: row.decisionBy
      ? (namesById.get(row.decisionBy) ?? null)
      : null,
    decisionAt: row.decisionAt ? row.decisionAt.toISOString() : null,
    decisionComment: row.decisionComment,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

function fetchApplicationSync(tx: Tx, applicationId: string): ApplicationDTO | null {
  const row = tx
    .select(applicationColumns)
    .from(applications)
    .innerJoin(teams, eq(applications.teamId, teams.id))
    .innerJoin(subjects, eq(applications.subjectId, subjects.id))
    .where(eq(applications.id, applicationId))
    .get();
  if (!row) return null;
  return mapApplicationsSync(tx, [row])[0] ?? null;
}

/**
 * A member of a complete team applies to a published subject.
 * Refused when the student has no team, the team is incomplete or already
 * assigned, the subject is not published/available, or the team already
 * applied to that subject.
 */
export async function submitApplication(
  db: DB,
  actor: PublicUser | null,
  input: ApplyToSubjectInput,
): Promise<ApplicationMutationResult> {
  const user = assertPermission(actor, "applications:create");
  return db.transaction((tx): ApplicationMutationResult => {
    const membership = tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(eq(teamMembers.userId, user.id))
      .get();
    const teamId = membership?.teamId ?? null;

    const teamMembersRows = teamId
      ? tx
          .select({ id: teamMembers.id })
          .from(teamMembers)
          .where(eq(teamMembers.teamId, teamId))
          .all()
      : [];
    const teamMemberCount = teamId ? teamMembersRows.length : null;

    const teamHasAssignment = teamId
      ? Boolean(
          tx
            .select({ id: assignments.id })
            .from(assignments)
            .where(eq(assignments.teamId, teamId))
            .get(),
        )
      : false;

    const subject = tx
      .select({
        id: subjects.id,
        title: subjects.title,
        status: subjects.status,
        published: subjects.published,
        availablePlaces: subjects.availablePlaces,
        proposedBy: subjects.proposedBy,
      })
      .from(subjects)
      .where(eq(subjects.id, input.subjectId))
      .get();

    const duplicateApplicationExists =
      teamId && subject
        ? Boolean(
            tx
              .select({ id: applications.id })
              .from(applications)
              .where(
                and(
                  eq(applications.teamId, teamId),
                  eq(applications.subjectId, subject.id),
                ),
              )
              .get(),
          )
        : false;

    const check = checkApplicationEligibility({
      teamMemberCount,
      teamHasAssignment,
      subjectExists: Boolean(subject),
      subjectStatus: subject?.status ?? "pending",
      subjectPublished: subject?.published ?? false,
      subjectAvailablePlaces: subject?.availablePlaces ?? 0,
      duplicateApplicationExists,
    });
    if (!check.ok) return { ok: false, error: check.reason };
    if (!teamId || !subject) {
      return { ok: false, error: "Candidature impossible." };
    }

    const now = new Date();
    const applicationId = crypto.randomUUID();
    tx.insert(applications)
      .values({
        id: applicationId,
        teamId,
        subjectId: subject.id,
        submittedBy: user.id,
        status: "pending",
        message: normalizeApplicationMessage(input.message),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const application = fetchApplicationSync(tx, applicationId);
    if (!application) {
      return { ok: false, error: "Candidature introuvable après création." };
    }
    const teamName =
      tx
        .select({ name: teams.name })
        .from(teams)
        .where(eq(teams.id, teamId))
        .get()?.name ?? "Une équipe";
    notifyUsersSync(
      tx,
      [subject.proposedBy],
      {
        type: "application_submitted",
        title: `Nouvelle candidature : ${subject.title}`,
        body: `L'équipe « ${teamName} » a candidaté à votre sujet « ${subject.title} ».`,
        link: "/dashboard/application-reviews",
      },
      now,
    );
    return { ok: true, application };
  });
}

/** A student tracks the applications submitted by their own team. */
export async function listOwnApplications(
  db: DB,
  actor: PublicUser | null,
): Promise<ApplicationDTO[]> {
  const user = assertPermission(actor, "applications:readOwn");
  const membership = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, user.id))
    .limit(1);
  const teamId = membership[0]?.teamId;
  if (!teamId) return [];

  const rows = await db
    .select(applicationColumns)
    .from(applications)
    .innerJoin(teams, eq(applications.teamId, teams.id))
    .innerJoin(subjects, eq(applications.subjectId, subjects.id))
    .where(eq(applications.teamId, teamId))
    .orderBy(desc(applications.createdAt));

  return db.transaction((tx) => mapApplicationsSync(tx, rows));
}

/**
 * Applications waiting for a decision:
 * - the PFE manager (`assignments:manage`) sees every application;
 * - a teacher/supervisor (`applications:reviewOwnSubject`) only sees the
 *   applications submitted to the subjects they proposed.
 */
export async function listApplicationsForReview(
  db: DB,
  actor: PublicUser | null,
): Promise<ApplicationDTO[]> {
  if (!actor) throw new UnauthorizedError();
  const canManageAll = hasPermission(actor.role, "assignments:manage");
  const canReviewOwn = hasPermission(
    actor.role,
    "applications:reviewOwnSubject",
  );
  if (!canManageAll && !canReviewOwn) {
    throw new ForbiddenError(
      "Accès refusé : vous n'êtes pas autorisé à examiner des candidatures.",
    );
  }

  const rows = canManageAll
    ? await db
        .select(applicationColumns)
        .from(applications)
        .innerJoin(teams, eq(applications.teamId, teams.id))
        .innerJoin(subjects, eq(applications.subjectId, subjects.id))
        .orderBy(desc(applications.createdAt))
    : await db
        .select(applicationColumns)
        .from(applications)
        .innerJoin(teams, eq(applications.teamId, teams.id))
        .innerJoin(subjects, eq(applications.subjectId, subjects.id))
        .where(eq(subjects.proposedBy, actor.id))
        .orderBy(desc(applications.createdAt));

  return db.transaction((tx) => mapApplicationsSync(tx, rows));
}

/**
 * Accept or reject a pending application.
 *
 * Accepting allocates the subject to the team: it creates the assignment
 * (status "awaiting_supervisor"), consumes one place on the subject, and
 * automatically rejects the team's other pending applications (a team only
 * gets one PFE project). All of this happens atomically in one transaction.
 *
 * Authorization: the PFE manager (`assignments:manage`) can review any
 * application; a teacher/supervisor can only review applications to their
 * own subjects (`applications:reviewOwnSubject` + ownership check).
 */
export async function reviewApplication(
  db: DB,
  actor: PublicUser | null,
  input: ReviewApplicationInput,
): Promise<ApplicationMutationResult> {
  if (!actor) throw new UnauthorizedError();
  const canManageAll = hasPermission(actor.role, "assignments:manage");
  const canReviewOwn = hasPermission(
    actor.role,
    "applications:reviewOwnSubject",
  );
  if (!canManageAll && !canReviewOwn) {
    throw new ForbiddenError(
      "Accès refusé : vous n'êtes pas autorisé à traiter des candidatures.",
    );
  }

  return db.transaction((tx): ApplicationMutationResult => {
    const row = tx
      .select({
        id: applications.id,
        teamId: applications.teamId,
        subjectId: applications.subjectId,
        status: applications.status,
        subjectTitle: subjects.title,
        subjectStatus: subjects.status,
        subjectPublished: subjects.published,
        subjectAvailablePlaces: subjects.availablePlaces,
        proposedBy: subjects.proposedBy,
      })
      .from(applications)
      .innerJoin(subjects, eq(applications.subjectId, subjects.id))
      .where(eq(applications.id, input.applicationId))
      .get();
    if (!row) return { ok: false, error: "Candidature introuvable." };

    if (!canManageAll) {
      assertCanManageOwnSubject(actor, row.proposedBy);
    }

    const teamHasAssignment = Boolean(
      tx
        .select({ id: assignments.id })
        .from(assignments)
        .where(eq(assignments.teamId, row.teamId))
        .get(),
    );

    const check = checkApplicationReview({
      decision: input.decision,
      status: row.status,
      teamHasAssignment,
      subjectStatus: row.subjectStatus,
      subjectPublished: row.subjectPublished,
      subjectAvailablePlaces: row.subjectAvailablePlaces,
    });
    if (!check.ok) return { ok: false, error: check.reason };

    const now = new Date();
    const comment = normalizeApplicationMessage(input.comment) || null;
    const teamMemberIds = tx
      .select({ userId: teamMembers.userId })
      .from(teamMembers)
      .where(eq(teamMembers.teamId, row.teamId))
      .all()
      .map((member) => member.userId);
    const autoRejectedRows =
      input.decision === "accepted"
        ? tx
            .select({
              id: applications.id,
              subjectTitle: subjects.title,
            })
            .from(applications)
            .innerJoin(subjects, eq(applications.subjectId, subjects.id))
            .where(
              and(
                eq(applications.teamId, row.teamId),
                eq(applications.status, "pending"),
                ne(applications.id, row.id),
              ),
            )
            .all()
        : [];

    if (input.decision === "accepted") {
      tx.insert(assignments)
        .values({
          id: crypto.randomUUID(),
          teamId: row.teamId,
          subjectId: row.subjectId,
          applicationId: row.id,
          supervisorId: null,
          assignedBy: actor.id,
          assignedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      tx.update(subjects)
        .set({
          availablePlaces: row.subjectAvailablePlaces - 1,
          updatedAt: now,
        })
        .where(eq(subjects.id, row.subjectId))
        .run();

      tx.update(applications)
        .set({
          status: "rejected",
          decisionBy: actor.id,
          decisionAt: now,
          decisionComment:
            "Équipe déjà affectée à un autre sujet (candidature clôturée automatiquement).",
          updatedAt: now,
        })
        .where(
          and(
            eq(applications.teamId, row.teamId),
            eq(applications.status, "pending"),
            ne(applications.id, row.id),
          ),
        )
        .run();
    }

    tx.update(applications)
      .set({
        status: input.decision,
        decisionBy: actor.id,
        decisionAt: now,
        decisionComment: comment,
        updatedAt: now,
      })
      .where(eq(applications.id, row.id))
      .run();

    const updated = fetchApplicationSync(tx, row.id);
    if (!updated) return { ok: false, error: "Candidature introuvable." };

    const accepted = input.decision === "accepted";
    notifyUsersSync(
      tx,
      teamMemberIds,
      {
        type: accepted ? "application_accepted" : "application_rejected",
        title: `${accepted ? "Candidature acceptée" : "Candidature rejetée"} : ${row.subjectTitle}`,
        body: accepted
          ? `Votre candidature pour le sujet « ${row.subjectTitle} » a été acceptée${
              comment ? ` (commentaire : ${comment})` : ""
            }.`
          : `Votre candidature pour le sujet « ${row.subjectTitle} » a été rejetée${
              comment ? ` (motif : ${comment})` : ""
            }.`,
        link: "/dashboard/applications",
      },
      now,
    );
    for (const other of autoRejectedRows) {
      notifyUsersSync(
        tx,
        teamMemberIds,
        {
          type: "application_rejected",
          title: `Candidature rejetée : ${other.subjectTitle}`,
          body: `Votre candidature pour le sujet « ${other.subjectTitle} » a été clôturée automatiquement car votre équipe a été affectée à un autre sujet.`,
          link: "/dashboard/applications",
        },
        now,
      );
    }
    return { ok: true, application: updated };
  });
}
