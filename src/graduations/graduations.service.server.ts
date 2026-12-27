import { and, asc, desc, eq } from "drizzle-orm";
import {
  ForbiddenError,
  UnauthorizedError,
  assertCanAccessGraduation,
  assertCanAccessProject,
  assertCanEvaluateGraduation,
  assertIsProjectMember,
  assertPermission,
} from "~/auth/authorize.server";
import {
  canAccessGraduation,
  canEvaluateGraduation,
  canSuperviseProject,
  hasPermission,
  isProjectMember,
} from "~/auth/permissions";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  assignments,
  graduationEvaluations,
  graduationJuryMembers,
  graduations,
  projectDocuments,
  subjects,
  teamMembers,
  teams,
  users,
} from "~/db/schema";
import {
  DELIVERABLE_TYPE_LABELS,
  type DownloadableDocumentDTO,
} from "~/projects/project.constants";
import { notifyUsersSync } from "~/notifications/notifications.service.server";
import { formatNotificationDateTime } from "~/notifications/notifications.logic";
import {
  diskDocumentStorage,
  encodeBase64,
  type DocumentStorage,
} from "~/projects/documentStorage.server";
import {
  GRADUATION_LIMITS,
  GRADUATION_RESULT_LABELS,
  type GraduationCapabilities,
  GraduationCandidateDocumentDTO,
  GraduationDetailDTO,
  GraduationDossierDTO,
  GraduationEvaluationDTO,
  GraduationJuryCandidateDTO,
  GraduationJuryMemberDTO,
  GraduationMutationResult,
  GraduationSummaryDTO,
} from "./graduation.constants";
import {
  checkDossierVerification,
  checkEvaluationSubmission,
  checkFinalDossier,
  checkJuryComposition,
  checkPublication,
  checkScheduleSlot,
  computeGraduationResult,
  findScheduleConflicts,
  parseGraduationAtUtc,
  type GraduationConflict,
  type ScheduleConflictCandidate,
} from "./graduations.logic";
import type {
  DownloadGraduationDocumentInput,
  GraduationIdInput,
  PublishGraduationResultsInput,
  ScheduleGraduationInput,
  SubmitEvaluationInput,
  SubmitFinalDossierInput,
  UnscheduleGraduationInput,
  VerifyDossierInput,
} from "./graduations.schemas";

/**
 * Module 5 — graduation dossier, scheduling & jury data access.
 *
 * A graduation is one row per Module 3 assignment (`projectId` in Module 4).
 * The final dossier references accepted versions of Module 4 deliverables;
 * the PFE manager verifies the dossier before scheduling can take place.
 * Every read/write re-checks RBAC + ownership server-side.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

type Person = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
};

interface AssignmentContext {
  row: {
    id: string;
    teamId: string;
    teamName: string;
    subjectTitle: string;
    supervisorId: string | null;
  };
  memberIds: string[];
  peopleById: Map<string, Person>;
}

interface GraduationContext extends AssignmentContext {
  graduation: typeof graduations.$inferSelect;
  juryUserIds: readonly string[];
}

const assignmentColumns = {
  id: assignments.id,
  teamId: assignments.teamId,
  teamName: teams.name,
  subjectTitle: subjects.title,
  supervisorId: assignments.supervisorId,
} as const;

function fetchPeopleById(tx: Tx): Map<string, Person> {
  const people = tx
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
    })
    .from(users)
    .all();
  return new Map(people.map((p) => [p.id, p]));
}

function fetchAssignmentContextSync(
  tx: Tx,
  assignmentId: string,
  peopleById: Map<string, Person>,
): AssignmentContext | null {
  const row = tx
    .select(assignmentColumns)
    .from(assignments)
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .where(eq(assignments.id, assignmentId))
    .get();
  if (!row) return null;
  const memberRows = tx
    .select({ userId: teamMembers.userId })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, row.teamId))
    .all();
  return {
    row,
    memberIds: memberRows.map((m) => m.userId),
    peopleById,
  };
}

/** Lazily create the single draft graduation row for an assignment. */
function getOrCreateGraduationSync(
  tx: Tx,
  assignmentId: string,
): typeof graduations.$inferSelect {
  const existing = tx
    .select()
    .from(graduations)
    .where(eq(graduations.assignmentId, assignmentId))
    .get();
  if (existing) return existing;
  const now = new Date();
  const [created] = tx
    .insert(graduations)
    .values({ id: crypto.randomUUID(), assignmentId, createdAt: now, updatedAt: now })
    .onConflictDoNothing()
    .returning()
    .all();
  return (
    created ??
    tx
      .select()
      .from(graduations)
      .where(eq(graduations.assignmentId, assignmentId))
      .get()!
  );
}

function fetchGraduationContextSync(
  tx: Tx,
  graduationId: string,
): GraduationContext | null {
  const graduation = tx
    .select()
    .from(graduations)
    .where(eq(graduations.id, graduationId))
    .get();
  if (!graduation) return null;
  const peopleById = fetchPeopleById(tx);
  const ctx = fetchAssignmentContextSync(tx, graduation.assignmentId, peopleById);
  if (!ctx) return null;
  const juryRows = tx
    .select({ userId: graduationJuryMembers.userId })
    .from(graduationJuryMembers)
    .where(eq(graduationJuryMembers.graduationId, graduation.id))
    .all();
  return {
    ...ctx,
    graduation,
    juryUserIds: juryRows.map((m) => m.userId),
  };
}

async function requireGraduationContext(
  db: DB,
  actor: PublicUser | null,
  graduationId: string,
): Promise<GraduationContext> {
  if (!actor) throw new UnauthorizedError();
  const ctx = db.transaction((tx) => fetchGraduationContextSync(tx, graduationId));
  if (!ctx) throw new ForbiddenError("Graduation introuvable.");
  assertCanAccessGraduation(actor, {
    teamMemberIds: ctx.memberIds,
    juryUserIds: ctx.juryUserIds,
    supervisorId: ctx.row.supervisorId,
  });
  return ctx;
}

function capabilitiesFor(
  actor: PublicUser,
  ctx: GraduationContext,
  evaluationCount: number,
  juryCount: number,
): GraduationCapabilities {
  const { graduation } = ctx;
  const member = isProjectMember(actor, ctx.memberIds);
  const supervisor = canSuperviseProject(actor, {
    supervisorId: ctx.row.supervisorId,
  });
  const manager = hasPermission(actor.role, "defenses:manage");
  return {
    canSubmitDossier:
      hasPermission(actor.role, "defenses:submitFinalOwn") &&
      member &&
      (graduation.status === "draft" ||
        graduation.status === "submitted" ||
        graduation.status === "correction_requested"),
    canVerifyDossier:
      manager &&
      (graduation.status === "submitted" ||
        graduation.status === "correction_requested"),
    canSchedule:
      manager &&
      (graduation.status === "ready" || graduation.status === "scheduled"),
    canEvaluate:
      canEvaluateGraduation(actor, ctx.juryUserIds) &&
      graduation.status === "scheduled",
    canPublishResults:
      hasPermission(actor.role, "defenses:publishResults") &&
      graduation.status === "scheduled" &&
      juryCount > 0 &&
      evaluationCount >= juryCount,
  };
}

function buildSummarySync(
  tx: Tx,
  ctx: GraduationContext,
  juryCount: number,
  evaluationCount: number,
): GraduationSummaryDTO {
  const { graduation, row } = ctx;
  const supervisor = row.supervisorId
    ? ctx.peopleById.get(row.supervisorId)
    : undefined;
  const published = graduation.status === "published";

  return {
    id: graduation.id,
    projectId: graduation.assignmentId,
    teamId: row.teamId,
    teamName: row.teamName,
    members: tx
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        studentNumber: users.studentNumber,
      })
      .from(teamMembers)
      .innerJoin(users, eq(teamMembers.userId, users.id))
      .where(eq(teamMembers.teamId, row.teamId))
      .orderBy(asc(teamMembers.joinedAt))
      .all(),
    subjectTitle: row.subjectTitle,
    supervisorId: row.supervisorId,
    supervisorName: supervisor?.name ?? null,
    status: graduation.status,
    submittedAt: graduation.submittedAt?.toISOString() ?? null,
    verifiedAt: graduation.dossierVerifiedAt?.toISOString() ?? null,
    scheduledAt: graduation.scheduledAt?.toISOString() ?? null,
    durationMinutes: graduation.durationMinutes,
    room: graduation.room,
    juryCount,
    evaluationCount,
    publishedAt: published ? (graduation.publishedAt?.toISOString() ?? null) : null,
    averageScore: published ? graduation.finalGrade : null,
    result: published ? graduation.result : null,
  };
}

function candidateDocumentsSync(
  tx: Tx,
  assignmentId: string,
): GraduationCandidateDocumentDTO[] {
  return tx
    .select()
    .from(projectDocuments)
    .where(eq(projectDocuments.assignmentId, assignmentId))
    .orderBy(desc(projectDocuments.createdAt), desc(projectDocuments.version))
    .all()
    .filter((doc) => doc.reviewStatus === "accepted")
    .map((doc) => ({
      id: doc.id,
      deliverableType: doc.deliverableType,
      title: doc.title,
      version: doc.version,
      fileName: doc.fileName,
      fileSize: doc.fileSize,
      reviewStatus: doc.reviewStatus,
      createdAt: doc.createdAt.toISOString(),
    }));
}

function documentLabel(
  documents: readonly GraduationCandidateDocumentDTO[],
  documentId: string | null,
): string | null {
  if (!documentId) return null;
  const doc = documents.find((d) => d.id === documentId);
  if (!doc) return null;
  return `${doc.title} · ${DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v${doc.version} (${doc.fileName})`;
}

function buildDossierSync(
  tx: Tx,
  ctx: GraduationContext,
  candidateDocuments: readonly GraduationCandidateDocumentDTO[],
): GraduationDossierDTO {
  const { graduation } = ctx;
  const submittedBy = graduation.submittedBy
    ? ctx.peopleById.get(graduation.submittedBy)
    : undefined;
  const verifiedBy = graduation.dossierVerifiedBy
    ? ctx.peopleById.get(graduation.dossierVerifiedBy)
    : undefined;
  return {
    reportDocumentId: graduation.reportDocumentId,
    reportDocumentLabel: documentLabel(candidateDocuments, graduation.reportDocumentId),
    presentationDocumentId: graduation.presentationDocumentId,
    presentationDocumentLabel: documentLabel(
      candidateDocuments,
      graduation.presentationDocumentId,
    ),
    repositoryUrl: graduation.repositoryUrl,
    jiraBoardUrl: graduation.jiraBoardUrl,
    notes: graduation.notes,
    submittedBy: graduation.submittedBy,
    submittedByName: submittedBy?.name ?? null,
    submittedAt: graduation.submittedAt?.toISOString() ?? null,
    verifiedBy: graduation.dossierVerifiedBy,
    verifiedByName: verifiedBy?.name ?? null,
    verifiedAt: graduation.dossierVerifiedAt?.toISOString() ?? null,
    correctionComment: graduation.dossierCorrectionComment,
  };
}

function buildJurySync(tx: Tx, ctx: GraduationContext): GraduationJuryMemberDTO[] {
  return tx
    .select({
      id: graduationJuryMembers.id,
      graduationId: graduationJuryMembers.graduationId,
      userId: graduationJuryMembers.userId,
      role: graduationJuryMembers.role,
    })
    .from(graduationJuryMembers)
    .where(eq(graduationJuryMembers.graduationId, ctx.graduation.id))
    .orderBy(asc(graduationJuryMembers.createdAt))
    .all()
    .map((member) => {
      const person = ctx.peopleById.get(member.userId);
      return {
        id: member.id,
        graduationId: member.graduationId,
        userId: member.userId,
        name: person?.name ?? "",
        email: person?.email ?? "",
        role: member.role,
      };
    });
}

/** Active non-student accounts eligible for jury service (manager only). */
function buildJuryCandidatesSync(
  tx: Tx,
  actor: PublicUser,
): GraduationJuryCandidateDTO[] {
  if (!hasPermission(actor.role, "defenses:manage")) return [];
  return tx
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(users)
    .where(eq(users.isActive, true))
    .orderBy(asc(users.name))
    .all()
    .filter(
      (row): row is GraduationJuryCandidateDTO => row.role !== "student",
    );
}

function buildEvaluationsSync(
  tx: Tx,
  actor: PublicUser,
  ctx: GraduationContext,
  jury: readonly GraduationJuryMemberDTO[],
): GraduationEvaluationDTO[] {
  if (!hasPermission(actor.role, "defenses:manage") && !ctx.juryUserIds.includes(actor.id)) {
    return [];
  }
  const rows = tx
    .select()
    .from(graduationEvaluations)
    .where(eq(graduationEvaluations.graduationId, ctx.graduation.id))
    .orderBy(asc(graduationEvaluations.submittedAt))
    .all();
  const juryByMemberId = new Map(jury.map((m) => [m.id, m]));
  return rows
    .map((row) => {
      const member = juryByMemberId.get(row.juryMemberId);
      if (!member) return null;
      return {
        id: row.id,
        graduationId: row.graduationId,
        juryMemberId: row.juryMemberId,
        userId: member.userId,
        name: member.name,
        role: member.role,
        score: row.score,
        appreciation: row.appreciation,
        submittedAt: row.submittedAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    })
    .filter(
      (ev): ev is GraduationEvaluationDTO =>
        ev !== null &&
        (hasPermission(actor.role, "defenses:manage") || ev.userId === actor.id),
    );
}

function buildDetailSync(
  tx: Tx,
  actor: PublicUser,
  ctx: GraduationContext,
): GraduationDetailDTO {
  const candidateDocuments = candidateDocumentsSync(tx, ctx.row.id);
  const jury = buildJurySync(tx, ctx);
  const evaluations = buildEvaluationsSync(tx, actor, ctx, jury);
  const evaluationCount = tx
    .select({ id: graduationEvaluations.id })
    .from(graduationEvaluations)
    .where(eq(graduationEvaluations.graduationId, ctx.graduation.id))
    .all().length;
  const published = ctx.graduation.status === "published";
  const publishedByName = published && ctx.graduation.publishedBy
    ? (ctx.peopleById.get(ctx.graduation.publishedBy)?.name ?? null)
    : null;
  return {
    summary: buildSummarySync(tx, ctx, jury.length, evaluationCount),
    capabilities: capabilitiesFor(actor, ctx, evaluationCount, jury.length),
    dossier: buildDossierSync(tx, ctx, candidateDocuments),
    candidateDocuments,
    jury,
    juryCandidates: buildJuryCandidatesSync(tx, actor),
    evaluations,
    deliberation: published ? ctx.graduation.deliberation : null,
    publishedByName,
  };
}

/** Graduations visible to the actor (own team, assigned jury/supervision, or all). */
export async function listGraduations(
  db: DB,
  actor: PublicUser | null,
): Promise<GraduationSummaryDTO[]> {
  if (!actor) throw new UnauthorizedError();
  const readable = (
    [
      "defenses:submitFinalOwn",
      "defenses:manage",
      "defenses:evaluate",
      "projects:readSupervised",
    ] as const
  ).some((permission) => hasPermission(actor.role, permission));
  if (!readable) {
    throw new ForbiddenError("Accès refusé pour votre rôle.");
  }

  return db.transaction((tx) => {
    const assignmentRows = tx
      .select(assignmentColumns)
      .from(assignments)
      .innerJoin(teams, eq(assignments.teamId, teams.id))
      .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
      .orderBy(desc(assignments.assignedAt))
      .all();
    const peopleById = fetchPeopleById(tx);
    const memberRows = tx
      .select({ teamId: teamMembers.teamId, userId: teamMembers.userId })
      .from(teamMembers)
      .all();
    const membersByTeam = new Map<string, string[]>();
    for (const row of memberRows) {
      const list = membersByTeam.get(row.teamId) ?? [];
      list.push(row.userId);
      membersByTeam.set(row.teamId, list);
    }
    const juryRows = tx
      .select({
        assignmentId: graduations.assignmentId,
        userId: graduationJuryMembers.userId,
      })
      .from(graduationJuryMembers)
      .innerJoin(
        graduations,
        eq(graduationJuryMembers.graduationId, graduations.id),
      )
      .all();
    const juryByAssignment = new Map<string, string[]>();
    for (const row of juryRows) {
      const list = juryByAssignment.get(row.assignmentId) ?? [];
      list.push(row.userId);
      juryByAssignment.set(row.assignmentId, list);
    }

    const result: GraduationSummaryDTO[] = [];
    for (const row of assignmentRows) {
      const memberIds = membersByTeam.get(row.teamId) ?? [];
      const juryUserIds = juryByAssignment.get(row.id) ?? [];
      if (
        !canAccessGraduation(actor, {
          supervisorId: row.supervisorId,
          teamMemberIds: memberIds,
          juryUserIds,
        })
      ) {
        continue;
      }
      const graduation = getOrCreateGraduationSync(tx, row.id);
      const juryCount = juryUserIds.length;
      const evaluationCount = tx
        .select({ id: graduationEvaluations.id })
        .from(graduationEvaluations)
        .where(eq(graduationEvaluations.graduationId, graduation.id))
        .all().length;
      result.push(
        buildSummarySync(
          tx,
          {
            row,
            memberIds,
            peopleById,
            graduation,
            juryUserIds,
          },
          juryCount,
          evaluationCount,
        ),
      );
    }
    return result;
  });
}

/** Full graduation detail (dossier, candidate versions, jury, evaluations). */
export async function getGraduationDetail(
  db: DB,
  actor: PublicUser | null,
  input: GraduationIdInput,
): Promise<GraduationDetailDTO> {
  if (!actor) throw new UnauthorizedError();
  const ctx = await requireGraduationContext(db, actor, input.graduationId);
  return db.transaction((tx) => buildDetailSync(tx, actor, ctx));
}

/** Student submits the accepted final report + presentation versions. */
export async function submitFinalDossier(
  db: DB,
  actor: PublicUser | null,
  input: SubmitFinalDossierInput,
): Promise<GraduationMutationResult<GraduationDetailDTO>> {
  const user = assertPermission(actor, "defenses:submitFinalOwn");
  const peopleById = db.transaction((tx) => fetchPeopleById(tx));
  const assignmentCtx = await (async () => {
    const ctx = db.transaction((tx) =>
      fetchAssignmentContextSync(tx, input.projectId, peopleById),
    );
    if (!ctx) {
      throw new ForbiddenError("Projet de fin d'études introuvable.");
    }
    assertCanAccessProject(user, {
      supervisorId: ctx.row.supervisorId,
      memberIds: ctx.memberIds,
    });
    assertIsProjectMember(user, ctx.memberIds);
    return ctx;
  })();

  const check = db.transaction((tx): GraduationMutationResult<GraduationContext> => {
    const graduation = getOrCreateGraduationSync(tx, input.projectId);
    if (
      graduation.status !== "draft" &&
      graduation.status !== "submitted" &&
      graduation.status !== "correction_requested"
    ) {
      return {
        ok: false,
        error: "Le dossier final ne peut plus être modifié à ce stade.",
      };
    }
    const docs = tx
      .select()
      .from(projectDocuments)
      .where(eq(projectDocuments.assignmentId, input.projectId))
      .all();
    const byId = new Map(docs.map((doc) => [doc.id, doc]));
    const juryRows = tx
      .select({ userId: graduationJuryMembers.userId })
      .from(graduationJuryMembers)
      .where(eq(graduationJuryMembers.graduationId, graduation.id))
      .all();
    const verdict = checkFinalDossier({
      supervisorAssigned: assignmentCtx.row.supervisorId !== null,
      reportDocument: byId.get(input.reportDocumentId) ?? null,
      presentationDocument: byId.get(input.presentationDocumentId) ?? null,
      openReviewCount: docs.filter((doc) => doc.reviewStatus !== "accepted").length,
    });
    if (!verdict.ok) return { ok: false, error: verdict.error };

    const now = new Date();
    const [updated] = tx
      .update(graduations)
      .set({
        status: "submitted",
        reportDocumentId: input.reportDocumentId,
        presentationDocumentId: input.presentationDocumentId,
        repositoryUrl: input.repositoryUrl ?? null,
        jiraBoardUrl: input.jiraBoardUrl ?? null,
        notes: input.notes ?? "",
        submittedBy: user.id,
        submittedAt: now,
        dossierVerifiedBy: null,
        dossierVerifiedAt: null,
        dossierCorrectionComment: null,
        updatedAt: now,
      })
      .where(eq(graduations.id, graduation.id))
      .returning()
      .all();
    return {
      ok: true,
      data: {
        ...assignmentCtx,
        graduation: updated,
        juryUserIds: juryRows.map((m) => m.userId),
      },
    };
  });
  if (!check.ok) return { ok: false, error: check.error };

  db.transaction((tx) => {
    const managers = tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "responsable"), eq(users.isActive, true)))
      .all()
      .map((manager) => manager.id);
    notifyUsersSync(
      tx,
      managers,
      {
        type: "dossier_submitted",
        title: `Dossier de soutenance déposé : ${check.data.row.subjectTitle}`,
        body: `L'équipe « ${check.data.row.teamName} » a déposé son dossier final pour « ${check.data.row.subjectTitle} ».`,
        link: `/dashboard/graduations/${check.data.graduation.id}`,
      },
      new Date(),
    );
  });

  return {
    ok: true,
    data: db.transaction((tx) => buildDetailSync(tx, user, check.data)),
  };
}

/** PFE manager verifies the dossier or requests a correction. */
export async function verifyDossier(
  db: DB,
  actor: PublicUser | null,
  input: VerifyDossierInput,
): Promise<GraduationMutationResult<GraduationDetailDTO>> {
  const user = assertPermission(actor, "defenses:manage");
  const ctx = await requireGraduationContext(db, actor, input.graduationId);
  const comment = input.comment ?? "";
  const verdict = checkDossierVerification(
    ctx.graduation.status,
    input.decision,
    comment,
  );
  if (!verdict.ok) return { ok: false, error: verdict.error };

  const updated = db.transaction((tx) => {
    const now = new Date();
    const [row] = tx
      .update(graduations)
      .set({
        status: input.decision === "verified" ? "ready" : "correction_requested",
        dossierVerifiedBy: user.id,
        dossierVerifiedAt: now,
        dossierCorrectionComment:
          input.decision === "correction_requested" ? comment : null,
        updatedAt: now,
      })
      .where(eq(graduations.id, ctx.graduation.id))
      .returning()
      .all();
    const verified = input.decision === "verified";
    notifyUsersSync(
      tx,
      ctx.memberIds,
      {
        type: verified ? "dossier_verified" : "dossier_correction_requested",
        title: `${verified ? "Dossier vérifié" : "Correction du dossier demandée"} : ${ctx.row.subjectTitle}`,
        body: verified
          ? `Votre dossier de soutenance pour « ${ctx.row.subjectTitle} » a été vérifié.`
          : `Votre dossier de soutenance pour « ${ctx.row.subjectTitle} » doit être corrigé${
              comment ? ` : ${comment}` : "."
            }`,
        link: `/dashboard/graduations/${ctx.graduation.id}`,
      },
      now,
    );
    return row;
  });
  return {
    ok: true,
    data: db.transaction((tx) =>
      buildDetailSync(tx, user, { ...ctx, graduation: updated }),
    ),
  };
}

function scheduleCandidatesSync(tx: Tx): ScheduleConflictCandidate[] {
  const rows = tx.select().from(graduations).all();
  const juryRows = tx
    .select({
      graduationId: graduationJuryMembers.graduationId,
      userId: graduationJuryMembers.userId,
    })
    .from(graduationJuryMembers)
    .all();
  const teamRows = tx
    .select({
      assignmentId: assignments.id,
      userId: teamMembers.userId,
    })
    .from(assignments)
    .innerJoin(teamMembers, eq(assignments.teamId, teamMembers.teamId))
    .all();
  const juryByGraduation = new Map<string, string[]>();
  for (const row of juryRows) {
    const list = juryByGraduation.get(row.graduationId) ?? [];
    list.push(row.userId);
    juryByGraduation.set(row.graduationId, list);
  }
  const membersByAssignment = new Map<string, string[]>();
  for (const row of teamRows) {
    const list = membersByAssignment.get(row.assignmentId) ?? [];
    list.push(row.userId);
    membersByAssignment.set(row.assignmentId, list);
  }
  return rows.map((row) => ({
    id: row.id,
    assignmentId: row.assignmentId,
    startMs: row.scheduledAt?.getTime() ?? null,
    durationMinutes: row.durationMinutes,
    room: row.room,
    juryUserIds: juryByGraduation.get(row.id) ?? [],
    teamMemberIds: membersByAssignment.get(row.assignmentId) ?? [],
  }));
}

function graduationLabelsSync(tx: Tx): Map<string, string> {
  const rows = tx
    .select({
      graduationId: graduations.id,
      teamName: teams.name,
      subjectTitle: subjects.title,
    })
    .from(graduations)
    .innerJoin(assignments, eq(graduations.assignmentId, assignments.id))
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .all();
  return new Map(
    rows.map((row) => [
      row.graduationId,
      `${row.teamName} — ${row.subjectTitle}`,
    ]),
  );
}

function describeScheduleConflicts(
  conflicts: readonly GraduationConflict[],
  labels: Map<string, string>,
  peopleById: Map<string, Person>,
): string {
  const messages = conflicts.slice(0, 3).map((conflict) => {
    const label = labels.get(conflict.otherId) ?? "une autre soutenance";
    switch (conflict.kind) {
      case "room":
        return `Conflit de salle avec ${label} (${conflict.room}).`;
      case "jury": {
        const name = peopleById.get(conflict.userId)?.name ?? conflict.userId;
        return `Conflit de jury : ${name} est déjà membre du jury de ${label}.`;
      }
      case "team":
        return `Conflit d'équipe : ${label} a déjà une soutenance sur ce créneau.`;
    }
  });
  const suffix =
    conflicts.length > 3 ? ` (+${conflicts.length - 3} autre(s) conflit(s))` : "";
  return `${messages.join(" ")}${suffix}`;
}

/** PFE manager sets the date, time, room and jury composition of a graduation. */
export async function scheduleGraduation(
  db: DB,
  actor: PublicUser | null,
  input: ScheduleGraduationInput,
): Promise<GraduationMutationResult<GraduationDetailDTO>> {
  const user = assertPermission(actor, "defenses:manage");
  const ctx = await requireGraduationContext(db, actor, input.graduationId);

  return db.transaction((tx): GraduationMutationResult<GraduationDetailDTO> => {
    const { graduation } = ctx;
    if (graduation.status !== "ready" && graduation.status !== "scheduled") {
      return {
        ok: false,
        error: "Le dossier final doit être vérifié avant la planification.",
      };
    }
    const scheduledAt = parseGraduationAtUtc(input.scheduledAt);
    const slot = checkScheduleSlot(
      scheduledAt.getTime(),
      input.durationMinutes,
      input.room,
    );
    if (!slot.ok) return slot;

    const peopleById = fetchPeopleById(tx);
    const juryCandidates = input.jury.map((member) => {
      const person = peopleById.get(member.userId);
      return {
        userId: member.userId,
        role: member.role,
        isActive: person?.isActive === true,
        isStudent: person?.role === "student",
      };
    });
    const composition = checkJuryComposition(
      juryCandidates,
      ctx.row.supervisorId,
    );
    if (!composition.ok) return composition;

    const evaluations = tx
      .select({ id: graduationEvaluations.id })
      .from(graduationEvaluations)
      .where(eq(graduationEvaluations.graduationId, graduation.id))
      .all();
    if (evaluations.length > 0) {
      return {
        ok: false,
        error:
          "Des évaluations ont déjà été enregistrées : la planification ne peut plus être modifiée.",
      };
    }

    const candidate: ScheduleConflictCandidate = {
      id: graduation.id,
      assignmentId: graduation.assignmentId,
      startMs: scheduledAt.getTime(),
      durationMinutes: input.durationMinutes,
      room: input.room,
      juryUserIds: input.jury.map((member) => member.userId),
      teamMemberIds: ctx.memberIds,
    };
    const conflicts = findScheduleConflicts(candidate, scheduleCandidatesSync(tx));
    if (conflicts.length > 0) {
      return {
        ok: false,
        error: describeScheduleConflicts(
          conflicts,
          graduationLabelsSync(tx),
          peopleById,
        ),
      };
    }

    const now = new Date();
    tx.delete(graduationJuryMembers)
      .where(eq(graduationJuryMembers.graduationId, graduation.id))
      .run();
    for (const member of input.jury) {
      tx.insert(graduationJuryMembers)
        .values({
          id: crypto.randomUUID(),
          graduationId: graduation.id,
          userId: member.userId,
          role: member.role,
          createdAt: now,
        })
        .run();
    }
    const [updated] = tx
      .update(graduations)
      .set({
        status: "scheduled",
        scheduledAt,
        durationMinutes: input.durationMinutes,
        room: input.room,
        updatedAt: now,
      })
      .where(eq(graduations.id, graduation.id))
      .returning()
      .all();
    notifyUsersSync(
      tx,
      [...ctx.memberIds, ...candidate.juryUserIds].filter(
        (id) => id !== user.id,
      ),
      {
        type: "graduation_scheduled",
        title: `Soutenance planifiée : ${ctx.row.subjectTitle}`,
        body: `La soutenance de l'équipe « ${ctx.row.teamName} » pour « ${ctx.row.subjectTitle} » est prévue le ${formatNotificationDateTime(scheduledAt)} en salle ${input.room}.`,
        link: `/dashboard/graduations/${graduation.id}`,
      },
      now,
    );
    return {
      ok: true,
      data: buildDetailSync(tx, user, {
        ...ctx,
        graduation: updated,
        juryUserIds: candidate.juryUserIds,
      }),
    };
  });
}

/** PFE manager cancels a schedule and clears its jury (only before evaluations). */
export async function unscheduleGraduation(
  db: DB,
  actor: PublicUser | null,
  input: UnscheduleGraduationInput,
): Promise<GraduationMutationResult<GraduationDetailDTO>> {
  const user = assertPermission(actor, "defenses:manage");
  const ctx = await requireGraduationContext(db, actor, input.graduationId);

  return db.transaction((tx): GraduationMutationResult<GraduationDetailDTO> => {
    if (ctx.graduation.status !== "scheduled") {
      return { ok: false, error: "Aucune soutenance planifiée à annuler." };
    }
    const evaluations = tx
      .select({ id: graduationEvaluations.id })
      .from(graduationEvaluations)
      .where(eq(graduationEvaluations.graduationId, ctx.graduation.id))
      .all();
    if (evaluations.length > 0) {
      return {
        ok: false,
        error:
          "Des évaluations ont déjà été enregistrées : la planification ne peut plus être annulée.",
      };
    }
    const now = new Date();
    tx.delete(graduationJuryMembers)
      .where(eq(graduationJuryMembers.graduationId, ctx.graduation.id))
      .run();
    const [updated] = tx
      .update(graduations)
      .set({
        status: "ready",
        scheduledAt: null,
        room: null,
        durationMinutes: GRADUATION_LIMITS.defaultDurationMinutes,
        updatedAt: now,
      })
      .where(eq(graduations.id, ctx.graduation.id))
      .returning()
      .all();
    notifyUsersSync(
      tx,
      [...ctx.memberIds, ...ctx.juryUserIds].filter((id) => id !== user.id),
      {
        type: "graduation_unscheduled",
        title: `Soutenance annulée : ${ctx.row.subjectTitle}`,
        body: `La soutenance de l'équipe « ${ctx.row.teamName} » pour « ${ctx.row.subjectTitle} » a été annulée.`,
        link: `/dashboard/graduations/${ctx.graduation.id}`,
      },
      now,
    );
    return {
      ok: true,
      data: buildDetailSync(tx, user, {
        ...ctx,
        graduation: updated,
        juryUserIds: [],
      }),
    };
  });
}

/**
 * PFE manager publishes the deliberation and final result once every jury
 * member has evaluated. The average /20 and admission decision are computed
 * server-side and become visible to all authorized actors.
 */
export async function publishGraduationResults(
  db: DB,
  actor: PublicUser | null,
  input: PublishGraduationResultsInput,
): Promise<GraduationMutationResult<GraduationDetailDTO>> {
  const user = assertPermission(actor, "defenses:publishResults");
  const ctx = await requireGraduationContext(db, actor, input.graduationId);

  return db.transaction((tx): GraduationMutationResult<GraduationDetailDTO> => {
    const juryCount = tx
      .select({ id: graduationJuryMembers.id })
      .from(graduationJuryMembers)
      .where(eq(graduationJuryMembers.graduationId, ctx.graduation.id))
      .all().length;
    const evaluations = tx
      .select({ score: graduationEvaluations.score })
      .from(graduationEvaluations)
      .where(eq(graduationEvaluations.graduationId, ctx.graduation.id))
      .all();
    const verdict = checkPublication(
      ctx.graduation.status,
      evaluations.length,
      juryCount,
      input.deliberation,
    );
    if (!verdict.ok) return verdict;

    const computed = computeGraduationResult(
      evaluations.map((evaluation) => evaluation.score),
      input.deliberation,
    );
    if (!computed.ok) return computed;

    const now = new Date();
    const [updated] = tx
      .update(graduations)
      .set({
        status: "published",
        deliberation: input.deliberation,
        finalGrade: computed.data.averageScore,
        result: computed.data.result,
        publishedBy: user.id,
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(graduations.id, ctx.graduation.id))
      .returning()
      .all();
    notifyUsersSync(
      tx,
      [...ctx.memberIds, ...ctx.juryUserIds].filter((id) => id !== user.id),
      {
        type: "graduation_result_published",
        title: `Résultats publiés : ${ctx.row.subjectTitle}`,
        body: `Les résultats de la soutenance de l'équipe « ${ctx.row.teamName} » sont publiés : ${GRADUATION_RESULT_LABELS[computed.data.result]} (moyenne ${computed.data.averageScore}/20).`,
        link: `/dashboard/graduations/${ctx.graduation.id}`,
      },
      now,
    );

    return {
      ok: true,
      data: buildDetailSync(tx, user, { ...ctx, graduation: updated }),
    };
  });
}

/**
 * Jury member records or updates their individual score (/20) + appreciation.
 * Only the assigned jury may evaluate, and only after the graduation is
 * scheduled; one evaluation per jury member (upsert on resubmission).
 */
export async function submitEvaluation(
  db: DB,
  actor: PublicUser | null,
  input: SubmitEvaluationInput,
): Promise<GraduationMutationResult<GraduationDetailDTO>> {
  if (!actor) throw new UnauthorizedError();
  const ctx = await requireGraduationContext(db, actor, input.graduationId);
  assertCanEvaluateGraduation(actor, ctx.juryUserIds);
  const verdict = checkEvaluationSubmission(
    ctx.graduation.status,
    input.score,
    input.appreciation,
  );
  if (!verdict.ok) return { ok: false, error: verdict.error };

  return db.transaction((tx): GraduationMutationResult<GraduationDetailDTO> => {
    const membership = tx
      .select({ id: graduationJuryMembers.id })
      .from(graduationJuryMembers)
      .where(
        and(
          eq(graduationJuryMembers.graduationId, ctx.graduation.id),
          eq(graduationJuryMembers.userId, actor.id),
        ),
      )
      .get();
    if (!membership) {
      return {
        ok: false,
        error: "Vous ne faites pas partie du jury de cette graduation.",
      };
    }
    const existing = tx
      .select()
      .from(graduationEvaluations)
      .where(
        and(
          eq(graduationEvaluations.graduationId, ctx.graduation.id),
          eq(graduationEvaluations.juryMemberId, membership.id),
        ),
      )
      .get();
    const now = new Date();
    if (existing) {
      tx.update(graduationEvaluations)
        .set({
          score: input.score,
          appreciation: input.appreciation,
          updatedAt: now,
        })
        .where(eq(graduationEvaluations.id, existing.id))
        .run();
    } else {
      tx.insert(graduationEvaluations)
        .values({
          id: crypto.randomUUID(),
          graduationId: ctx.graduation.id,
          juryMemberId: membership.id,
          score: input.score,
          appreciation: input.appreciation,
          submittedAt: now,
          updatedAt: now,
        })
        .run();
    }
    return { ok: true, data: buildDetailSync(tx, actor, ctx) };
  });
}

/**
 * Download a document from the graduation dossier.
 * Jury members (who are not also project members/supervisor/manager) may only
 * read the accepted dossier documents (report + presentation), not all project
 * versions.
 */
export async function downloadGraduationDocument(
  db: DB,
  actor: PublicUser | null,
  input: DownloadGraduationDocumentInput,
  storage: DocumentStorage = diskDocumentStorage(),
): Promise<DownloadableDocumentDTO | null> {
  const ctx = await requireGraduationContext(db, actor, input.graduationId);
  const doc = db
    .select({
      id: projectDocuments.id,
      assignmentId: projectDocuments.assignmentId,
      fileName: projectDocuments.fileName,
      mimeType: projectDocuments.mimeType,
      storageKey: projectDocuments.storageKey,
    })
    .from(projectDocuments)
    .where(eq(projectDocuments.id, input.documentId))
    .get();
  if (!doc || doc.assignmentId !== ctx.row.id) return null;

  const isProjectActor =
    hasPermission(actor!.role, "defenses:manage") ||
    isProjectMember(actor!, ctx.memberIds) ||
    canSuperviseProject(actor!, { supervisorId: ctx.row.supervisorId });
  if (!isProjectActor) {
    const inDossier =
      ctx.graduation.status !== "draft" &&
      (doc.id === ctx.graduation.reportDocumentId ||
        doc.id === ctx.graduation.presentationDocumentId);
    if (!inDossier) return null;
  }
  const bytes = await storage.read(doc.storageKey);
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    contentBase64: encodeBase64(bytes),
  };
}
