import { asc, desc, eq } from "drizzle-orm";
import {
  ForbiddenError,
  UnauthorizedError,
  assertCanAccessGraduation,
  assertCanAccessProject,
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
import {
  diskDocumentStorage,
  encodeBase64,
  type DocumentStorage,
} from "~/projects/documentStorage.server";
import type {
  GraduationCapabilities,
  GraduationCandidateDocumentDTO,
  GraduationDetailDTO,
  GraduationDossierDTO,
  GraduationEvaluationDTO,
  GraduationJuryMemberDTO,
  GraduationMutationResult,
  GraduationSummaryDTO,
} from "./graduation.constants";
import {
  checkDossierVerification,
  checkFinalDossier,
} from "./graduations.logic";
import type {
  DownloadGraduationDocumentInput,
  GraduationIdInput,
  SubmitFinalDossierInput,
  VerifyDossierInput,
} from "./graduations.schemas";

/**
 * Module 5 — graduation dossier submission & verification data access.
 *
 * A graduation is one row per Module 3 assignment (`projectId` in Module 4).
 * The final dossier references accepted versions of Module 4 deliverables;
 * the PFE manager verifies the dossier before scheduling can take place.
 * Every read/write re-checks RBAC + ownership server-side.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

type Person = { id: string; name: string; email: string; role: Role };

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
  juryUserIds: string[];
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
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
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
      graduation.status === "scheduled",
  };
}

function buildSummarySync(tx: Tx, ctx: GraduationContext): GraduationSummaryDTO {
  const { graduation, row } = ctx;
  const juryCount = tx
    .select({ id: graduationJuryMembers.id })
    .from(graduationJuryMembers)
    .where(eq(graduationJuryMembers.graduationId, graduation.id))
    .all().length;
  const evaluationCount = tx
    .select({ id: graduationEvaluations.id })
    .from(graduationEvaluations)
    .where(eq(graduationEvaluations.graduationId, graduation.id))
    .all().length;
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
  const published = ctx.graduation.status === "published";
  const publishedByName = published && ctx.graduation.publishedBy
    ? (ctx.peopleById.get(ctx.graduation.publishedBy)?.name ?? null)
    : null;
  return {
    summary: buildSummarySync(tx, ctx),
    capabilities: capabilitiesFor(actor, ctx),
    dossier: buildDossierSync(tx, ctx, candidateDocuments),
    candidateDocuments,
    jury,
    evaluations: buildEvaluationsSync(tx, actor, ctx, jury),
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
      result.push(
        buildSummarySync(tx, {
          row,
          memberIds,
          peopleById,
          graduation,
          juryUserIds,
        }),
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
    return row;
  });
  return {
    ok: true,
    data: db.transaction((tx) =>
      buildDetailSync(tx, user, { ...ctx, graduation: updated }),
    ),
  };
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
