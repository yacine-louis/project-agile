import { asc, desc, eq } from "drizzle-orm";
import {
  ForbiddenError,
  UnauthorizedError,
  assertCanAccessProject,
  assertCanSuperviseProject,
  assertIsProjectMember,
  assertPermission,
} from "~/auth/authorize.server";
import {
  canAccessProject,
  canSuperviseProject,
  hasPermission,
  isProjectMember,
} from "~/auth/permissions";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  assignments,
  projectComments,
  projectDocuments,
  projectMeetings,
  projectMilestones,
  subjects,
  teamMembers,
  teams,
  users,
} from "~/db/schema";
import { notifyUsersSync } from "~/notifications/notifications.service.server";
import {
  formatNotificationDate,
  formatNotificationDateTime,
} from "~/notifications/notifications.logic";
import {
  DELIVERABLE_TYPE_LABELS,
  PROJECT_LIMITS,
  type DownloadableDocumentDTO,
  type MilestoneDTO,
  type ProjectCapabilities,
  type ProjectCommentDTO,
  type ProjectDetailDTO,
  type ProjectDocumentDTO,
  type ProjectMeetingDTO,
  type ProjectMutationResult,
  type ProjectSummaryDTO,
} from "./project.constants";
import { diskDocumentStorage, encodeBase64, type DocumentStorage } from "./documentStorage.server";
import {
  checkCommentAddressing,
  checkDocumentReview,
  checkDocumentUpload,
  checkMeetingCompletion,
  checkMeetingDecision,
  computeProgress,
  documentStorageKey,
  isMilestoneOverdue,
  nextDocumentVersion,
  parseDueDateEndOfUtcDay,
  parseProposedAtUtc,
} from "./projects.logic";
import type {
  AddressCommentInput,
  CompleteMeetingInput,
  CreateCommentInput,
  CreateMilestoneInput,
  DecideMeetingInput,
  DeleteMilestoneInput,
  DocumentIdInput,
  ProjectIdInput,
  RequestMeetingInput,
  ReviewDocumentInput,
  UpdateMilestoneInput,
  UpdateMilestoneStatusInput,
  UploadDocumentMetaInput,
} from "./projects.schemas";

/**
 * Module 4 — PFE monitoring & supervision data access + business rules.
 *
 * A "project" is an assignment (subject + team + supervisor) from Module 3.
 * Every read/write re-checks the RBAC permission AND project ownership
 * (`canAccessProject`, `canSuperviseProject`, `isProjectMember`) server-side.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

interface ProjectRow {
  id: string;
  teamId: string;
  teamName: string;
  subjectId: string;
  subjectTitle: string;
  subjectDomain: string;
  subjectSpecialization: string;
  supervisorId: string | null;
  assignedBy: string;
  assignedAt: Date;
  updatedAt: Date;
}

const projectColumns = {
  id: assignments.id,
  teamId: assignments.teamId,
  teamName: teams.name,
  subjectId: assignments.subjectId,
  subjectTitle: subjects.title,
  subjectDomain: subjects.domain,
  subjectSpecialization: subjects.specialization,
  supervisorId: assignments.supervisorId,
  assignedBy: assignments.assignedBy,
  assignedAt: assignments.assignedAt,
  updatedAt: assignments.updatedAt,
} as const;

interface ProjectContext {
  row: ProjectRow;
  memberIds: string[];
  peopleById: Map<
    string,
    { id: string; name: string; email: string; role: PublicUser["role"] }
  >;
}

function fetchProjectContextSync(tx: Tx, projectId: string): ProjectContext | null {
  const row = tx
    .select(projectColumns)
    .from(assignments)
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .where(eq(assignments.id, projectId))
    .get();
  if (!row) return null;

  const memberRows = tx
    .select({ userId: teamMembers.userId })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, row.teamId))
    .all();

  const people = tx
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(users)
    .all();

  return {
    row,
    memberIds: memberRows.map((m) => m.userId),
    peopleById: new Map(people.map((p) => [p.id, p])),
  };
}

async function requireProjectContext(
  db: DB,
  actor: PublicUser | null,
  projectId: string,
): Promise<ProjectContext> {
  if (!actor) throw new UnauthorizedError();
  const ctx = db.transaction((tx) => fetchProjectContextSync(tx, projectId));
  if (!ctx) {
    throw new ForbiddenError("Projet de fin d'études introuvable.");
  }
  assertCanAccessProject(actor, {
    supervisorId: ctx.row.supervisorId,
    memberIds: ctx.memberIds,
  });
  return ctx;
}

function capabilitiesFor(
  actor: PublicUser,
  ctx: ProjectContext,
): ProjectCapabilities {
  const member = isProjectMember(actor, ctx.memberIds);
  const supervisor = canSuperviseProject(actor, {
    supervisorId: ctx.row.supervisorId,
  });
  const hasSupervisor = ctx.row.supervisorId !== null;
  return {
    canUpdateProgress:
      (hasPermission(actor.role, "progress:updateOwn") && member) ||
      (hasPermission(actor.role, "milestones:manageSupervised") && supervisor),
    canManageMilestones:
      hasPermission(actor.role, "milestones:manageSupervised") && supervisor,
    canUploadDocuments:
      hasPermission(actor.role, "documents:uploadOwn") && member && hasSupervisor,
    canReviewDocuments:
      hasPermission(actor.role, "documents:reviewSupervised") && supervisor,
    canRequestMeeting:
      hasPermission(actor.role, "meetings:requestOwn") && member && hasSupervisor,
    canManageMeetings:
      hasPermission(actor.role, "meetings:manageSupervised") && supervisor,
    canComment:
      hasPermission(actor.role, "comments:createSupervised") && supervisor,
    canAddressComments:
      hasPermission(actor.role, "comments:addressOwn") && member,
  };
}

function buildSummarySync(
  tx: Tx,
  ctx: ProjectContext,
  now: Date = new Date(),
): ProjectSummaryDTO {
  const { row } = ctx;
  const memberRows = tx
    .select({
      userId: teamMembers.userId,
      name: users.name,
      email: users.email,
      studentNumber: users.studentNumber,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .where(eq(teamMembers.teamId, row.teamId))
    .orderBy(asc(teamMembers.joinedAt))
    .all();

  const milestoneRows = tx
    .select({
      status: projectMilestones.status,
      dueAt: projectMilestones.dueAt,
    })
    .from(projectMilestones)
    .where(eq(projectMilestones.assignmentId, row.id))
    .all();
  const progress = computeProgress(milestoneRows, now);

  const docs = tx
    .select({ reviewStatus: projectDocuments.reviewStatus })
    .from(projectDocuments)
    .where(eq(projectDocuments.assignmentId, row.id))
    .all();
  const meetings = tx
    .select({ status: projectMeetings.status })
    .from(projectMeetings)
    .where(eq(projectMeetings.assignmentId, row.id))
    .all();
  const comments = tx
    .select({ addressed: projectComments.addressed })
    .from(projectComments)
    .where(eq(projectComments.assignmentId, row.id))
    .all();

  const supervisor = row.supervisorId
    ? ctx.peopleById.get(row.supervisorId)
    : undefined;

  return {
    id: row.id,
    teamId: row.teamId,
    teamName: row.teamName,
    members: memberRows.map((m) => ({
      userId: m.userId,
      name: m.name,
      email: m.email,
      studentNumber: m.studentNumber,
    })),
    subjectId: row.subjectId,
    subjectTitle: row.subjectTitle,
    subjectDomain: row.subjectDomain,
    subjectSpecialization: row.subjectSpecialization,
    supervisorId: row.supervisorId,
    supervisorName: supervisor?.name ?? null,
    supervisorEmail: supervisor?.email ?? null,
    assignedAt: row.assignedAt.toISOString(),
    milestoneCount: progress.milestoneCount,
    completedMilestoneCount: progress.completedMilestoneCount,
    overdueMilestoneCount: progress.overdueMilestoneCount,
    progressPercent: progress.progressPercent,
    state: progress.state,
    nextDeadline: progress.nextDeadline,
    pendingReviewCount: docs.filter((d) => d.reviewStatus === "pending").length,
    pendingMeetingCount: meetings.filter((m) => m.status === "pending").length,
    unaddressedCommentCount: comments.filter((c) => !c.addressed).length,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapMilestoneSync(row: {
  id: string;
  assignmentId: string;
  title: string;
  description: string;
  dueAt: Date;
  status: MilestoneDTO["status"];
  position: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}, peopleById: ProjectContext["peopleById"], now: Date): MilestoneDTO {
  return {
    id: row.id,
    projectId: row.assignmentId,
    title: row.title,
    description: row.description,
    dueAt: row.dueAt.toISOString(),
    status: row.status,
    isOverdue: isMilestoneOverdue(row, now),
    position: row.position,
    createdBy: row.createdBy,
    createdByName: peopleById.get(row.createdBy)?.name ?? "",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function fetchDetailSync(
  tx: Tx,
  actor: PublicUser,
  ctx: ProjectContext,
  now: Date = new Date(),
): ProjectDetailDTO {
  const projectId = ctx.row.id;
  const summary = buildSummarySync(tx, ctx, now);

  const milestoneRows = tx
    .select()
    .from(projectMilestones)
    .where(eq(projectMilestones.assignmentId, projectId))
    .orderBy(asc(projectMilestones.dueAt), asc(projectMilestones.position))
    .all();
  const milestones = milestoneRows.map((row) =>
    mapMilestoneSync(row, ctx.peopleById, now),
  );
  const milestoneById = new Map(milestones.map((m) => [m.id, m]));

  const documentRows = tx
    .select()
    .from(projectDocuments)
    .where(eq(projectDocuments.assignmentId, projectId))
    .orderBy(
      desc(projectDocuments.createdAt),
      desc(projectDocuments.version),
    )
    .all();
  const documents: ProjectDocumentDTO[] = documentRows.map((row) => ({
    id: row.id,
    projectId: row.assignmentId,
    milestoneId: row.milestoneId,
    milestoneTitle: row.milestoneId
      ? (milestoneById.get(row.milestoneId)?.title ?? null)
      : null,
    deliverableType: row.deliverableType,
    title: row.title,
    version: row.version,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    uploadedBy: row.uploadedBy,
    uploadedByName: ctx.peopleById.get(row.uploadedBy)?.name ?? "",
    createdAt: row.createdAt.toISOString(),
    reviewStatus: row.reviewStatus,
    reviewedBy: row.reviewedBy,
    reviewedByName: row.reviewedBy
      ? (ctx.peopleById.get(row.reviewedBy)?.name ?? null)
      : null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewComment: row.reviewComment,
  }));
  const documentById = new Map(documents.map((d) => [d.id, d]));

  const meetingRows = tx
    .select()
    .from(projectMeetings)
    .where(eq(projectMeetings.assignmentId, projectId))
    .orderBy(desc(projectMeetings.proposedAt), desc(projectMeetings.requestedAt))
    .all();
  const meetings: ProjectMeetingDTO[] = meetingRows.map((row) => ({
    id: row.id,
    projectId: row.assignmentId,
    requestedBy: row.requestedBy,
    requestedByName: ctx.peopleById.get(row.requestedBy)?.name ?? "",
    requestedAt: row.requestedAt.toISOString(),
    proposedAt: row.proposedAt.toISOString(),
    agenda: row.agenda,
    location: row.location,
    status: row.status,
    decidedBy: row.decidedBy,
    decidedByName: row.decidedBy
      ? (ctx.peopleById.get(row.decidedBy)?.name ?? null)
      : null,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    responseNote: row.responseNote,
  }));

  const commentRows = tx
    .select()
    .from(projectComments)
    .where(eq(projectComments.assignmentId, projectId))
    .orderBy(desc(projectComments.createdAt))
    .all();
  const comments: ProjectCommentDTO[] = commentRows.map((row) => {
    const doc = row.documentId ? documentById.get(row.documentId) : undefined;
    return {
      id: row.id,
      projectId: row.assignmentId,
      authorId: row.authorId,
      authorName: ctx.peopleById.get(row.authorId)?.name ?? "",
      documentId: row.documentId,
      documentLabel: doc
        ? `${DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v${doc.version}`
        : null,
      body: row.body,
      addressed: row.addressed,
      addressedById: row.addressedById,
      addressedByName: row.addressedById
        ? (ctx.peopleById.get(row.addressedById)?.name ?? null)
        : null,
      addressedAt: row.addressedAt ? row.addressedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return {
    summary,
    capabilities: capabilitiesFor(actor, ctx),
    milestones,
    documents,
    meetings,
    comments,
  };
}

/** Projects visible to the actor (own team, supervised projects, or all). */
export async function listProjects(
  db: DB,
  actor: PublicUser | null,
): Promise<ProjectSummaryDTO[]> {
  if (!actor) throw new UnauthorizedError();
  const readable = (["projects:readOwn", "projects:readSupervised", "projects:readAll"] as const).some(
    (permission) => hasPermission(actor.role, permission),
  );
  if (!readable) {
    throw new ForbiddenError("Accès refusé pour votre rôle.");
  }

  const rows = await db
    .select(projectColumns)
    .from(assignments)
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .orderBy(desc(assignments.assignedAt));
  const memberRows = await db
    .select({ teamId: teamMembers.teamId, userId: teamMembers.userId })
    .from(teamMembers);
  const membersByTeam = new Map<string, string[]>();
  for (const row of memberRows) {
    const list = membersByTeam.get(row.teamId) ?? [];
    list.push(row.userId);
    membersByTeam.set(row.teamId, list);
  }

  return db.transaction((tx) => {
    const people = tx
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .all();
    const peopleById = new Map(people.map((p) => [p.id, p]));
    const result: ProjectSummaryDTO[] = [];
    for (const row of rows) {
      const memberIds = membersByTeam.get(row.teamId) ?? [];
      if (
        !canAccessProject(actor, {
          supervisorId: row.supervisorId,
          memberIds,
        })
      ) {
        continue;
      }
      result.push(
        buildSummarySync(
          tx,
          { row, memberIds, peopleById },
        ),
      );
    }
    return result;
  });
}

/** Full detail (progress, milestones, documents, meetings, comments). */
export async function getProject(
  db: DB,
  actor: PublicUser | null,
  input: ProjectIdInput,
): Promise<ProjectDetailDTO> {
  if (!actor) throw new UnauthorizedError();
  const ctx = await requireProjectContext(db, actor, input.projectId);
  return db.transaction((tx) => fetchDetailSync(tx, actor, ctx));
}

/** Read the bytes of one document version as base64 (client builds a Blob). */
export async function downloadDocument(
  db: DB,
  actor: PublicUser | null,
  input: DocumentIdInput,
  storage: DocumentStorage = diskDocumentStorage(),
): Promise<DownloadableDocumentDTO | null> {
  const ctx = await requireProjectContext(db, actor, input.projectId);
  const doc = await db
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
  const bytes = await storage.read(doc.storageKey);
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    contentBase64: encodeBase64(bytes),
  };
}

/** Supervisor/manager creates a milestone with a deadline. */
export async function createMilestone(
  db: DB,
  actor: PublicUser | null,
  input: CreateMilestoneInput,
): Promise<ProjectMutationResult<MilestoneDTO>> {
  const user = assertPermission(actor, "milestones:manageSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  const dueAt = parseDueDateEndOfUtcDay(input.dueDate);

  return db.transaction((tx): ProjectMutationResult<MilestoneDTO> => {
    const existing = tx
      .select({ id: projectMilestones.id })
      .from(projectMilestones)
      .where(eq(projectMilestones.assignmentId, input.projectId))
      .all();
    if (existing.length >= PROJECT_LIMITS.maxMilestones) {
      return {
        ok: false,
        error: `Le nombre de jalons est limité à ${PROJECT_LIMITS.maxMilestones}.`,
      };
    }
    const now = new Date();
    const [created] = tx
      .insert(projectMilestones)
      .values({
        assignmentId: input.projectId,
        title: input.title,
        description: input.description ?? "",
        dueAt,
        status: "not_started",
        position: existing.length,
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .all();
    notifyUsersSync(
      tx,
      ctx.memberIds,
      {
        type: "milestone_created",
        title: `Nouveau jalon : ${input.title}`,
        body: `Un nouveau jalon « ${input.title} » a été défini pour « ${ctx.row.subjectTitle} », échéance le ${formatNotificationDate(dueAt)}.`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );
    return {
      ok: true,
      data: mapMilestoneSync(created, ctx.peopleById, now),
    };
  });
}

/** Supervisor/manager edits a milestone's title, description or deadline. */
export async function updateMilestone(
  db: DB,
  actor: PublicUser | null,
  input: UpdateMilestoneInput,
): Promise<ProjectMutationResult<MilestoneDTO>> {
  const user = assertPermission(actor, "milestones:manageSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  return db.transaction((tx): ProjectMutationResult<MilestoneDTO> => {
    const existing = tx
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, input.milestoneId))
      .get();
    if (!existing || existing.assignmentId !== input.projectId) {
      return { ok: false, error: "Jalon introuvable pour ce projet." };
    }
    const now = new Date();
    tx.update(projectMilestones)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.dueDate !== undefined
          ? { dueAt: parseDueDateEndOfUtcDay(input.dueDate) }
          : {}),
        updatedAt: now,
      })
      .where(eq(projectMilestones.id, existing.id))
      .run();
    const updated = tx
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, existing.id))
      .get();
    if (!updated) return { ok: false, error: "Jalon introuvable pour ce projet." };
    notifyUsersSync(
      tx,
      ctx.memberIds,
      {
        type: "milestone_updated",
        title: `Jalon modifié : ${updated.title}`,
        body: `Le jalon « ${updated.title} » de « ${ctx.row.subjectTitle} » a été modifié, échéance le ${formatNotificationDate(updated.dueAt)}.`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );
    return {
      ok: true,
      data: mapMilestoneSync(updated, ctx.peopleById, now),
    };
  });
}

/** Student team (or supervisor/manager) updates a milestone's progress. */
export async function updateMilestoneStatus(
  db: DB,
  actor: PublicUser | null,
  input: UpdateMilestoneStatusInput,
): Promise<ProjectMutationResult<MilestoneDTO>> {
  if (!actor) throw new UnauthorizedError();
  const ctx = await requireProjectContext(db, actor, input.projectId);
  const allowed =
    (hasPermission(actor.role, "progress:updateOwn") &&
      isProjectMember(actor, ctx.memberIds)) ||
    (hasPermission(actor.role, "milestones:manageSupervised") &&
      canSuperviseProject(actor, { supervisorId: ctx.row.supervisorId }));
  if (!allowed) {
    throw new ForbiddenError(
      "Vous n'êtes pas autorisé à mettre à jour l'avancement de ce PFE.",
    );
  }

  return db.transaction((tx): ProjectMutationResult<MilestoneDTO> => {
    const existing = tx
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, input.milestoneId))
      .get();
    if (!existing || existing.assignmentId !== input.projectId) {
      return { ok: false, error: "Jalon introuvable pour ce projet." };
    }
    const now = new Date();
    tx.update(projectMilestones)
      .set({ status: input.status, updatedAt: now })
      .where(eq(projectMilestones.id, existing.id))
      .run();
    const updated = tx
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, existing.id))
      .get();
    if (!updated) return { ok: false, error: "Jalon introuvable pour ce projet." };
    return {
      ok: true,
      data: mapMilestoneSync(updated, ctx.peopleById, now),
    };
  });
}

/** Supervisor/manager deletes a milestone (linked documents keep their title). */
export async function deleteMilestone(
  db: DB,
  actor: PublicUser | null,
  input: DeleteMilestoneInput,
): Promise<ProjectMutationResult<{ id: string }>> {
  const user = assertPermission(actor, "milestones:manageSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  return db.transaction((tx): ProjectMutationResult<{ id: string }> => {
    const existing = tx
      .select({ id: projectMilestones.id, assignmentId: projectMilestones.assignmentId })
      .from(projectMilestones)
      .where(eq(projectMilestones.id, input.milestoneId))
      .get();
    if (!existing || existing.assignmentId !== input.projectId) {
      return { ok: false, error: "Jalon introuvable pour ce projet." };
    }
    tx.delete(projectMilestones)
      .where(eq(projectMilestones.id, existing.id))
      .run();
    return { ok: true, data: { id: existing.id } };
  });
}

/**
 * Student uploads a new version of a deliverable. Every upload is immutable:
 * the version number is computed from existing versions of the same
 * (`projectId`, `deliverableType`) pair.
 */
export async function uploadDocument(
  db: DB,
  actor: PublicUser | null,
  input: UploadDocumentMetaInput,
  bytes: Uint8Array,
  storage: DocumentStorage = diskDocumentStorage(),
): Promise<ProjectMutationResult<ProjectDocumentDTO>> {
  const user = assertPermission(actor, "documents:uploadOwn");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertIsProjectMember(user, ctx.memberIds);
  if (ctx.row.supervisorId === null) {
    return {
      ok: false,
      error: "Aucun encadrant n'est affecté à ce projet pour le moment.",
    };
  }

  const milestoneCheck = input.milestoneId
    ? db.transaction((tx) => {
        const milestone = tx
          .select({ assignmentId: projectMilestones.assignmentId })
          .from(projectMilestones)
          .where(eq(projectMilestones.id, input.milestoneId!))
          .get();
        return {
          milestoneExists: Boolean(milestone),
          milestoneBelongsToProject:
            milestone?.assignmentId === input.projectId,
        };
      })
    : { milestoneExists: true, milestoneBelongsToProject: true };

  const check = checkDocumentUpload({
    ...milestoneCheck,
    fileName: input.fileName,
    fileSize: input.fileSize,
    bytesLength: bytes.length,
  });
  if (!check.ok) return { ok: false, error: check.error };

  const documentId = crypto.randomUUID();
  const storageKey = documentStorageKey(input.projectId, documentId, input.fileName);
  await storage.save(storageKey, bytes);

  try {
    return await db.transaction((tx): ProjectMutationResult<ProjectDocumentDTO> => {
      // Version numbers are scoped per (assignment, deliverable type).
      const existingVersions = tx
        .select({
          version: projectDocuments.version,
          deliverableType: projectDocuments.deliverableType,
        })
        .from(projectDocuments)
        .where(eq(projectDocuments.assignmentId, input.projectId))
        .all();
      const typedVersion = nextDocumentVersion(
        existingVersions
          .filter((d) => d.deliverableType === input.deliverableType)
          .map((d) => d.version),
      );

      const now = new Date();
      const [created] = tx
        .insert(projectDocuments)
        .values({
          id: documentId,
          assignmentId: input.projectId,
          milestoneId: input.milestoneId ?? null,
          deliverableType: input.deliverableType,
          title: input.title,
          version: typedVersion,
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSize: bytes.length,
          storageKey,
          uploadedBy: user.id,
          createdAt: now,
          reviewStatus: "pending",
        })
        .returning()
        .all();
      notifyUsersSync(
        tx,
        [ctx.row.supervisorId],
        {
          type: "document_uploaded",
          title: `Nouveau livrable : ${input.title}`,
          body: `${user.name} a déposé « ${input.title} » (${DELIVERABLE_TYPE_LABELS[input.deliverableType]} v${typedVersion}) pour « ${ctx.row.subjectTitle} ».`,
          link: `/dashboard/projects/${input.projectId}`,
        },
        now,
      );
      return {
        ok: true,
        data: {
          id: created.id,
          projectId: created.assignmentId,
          milestoneId: created.milestoneId,
          milestoneTitle: input.milestoneId
            ? (tx
                .select({ title: projectMilestones.title })
                .from(projectMilestones)
                .where(eq(projectMilestones.id, input.milestoneId))
                .get()?.title ?? null)
            : null,
          deliverableType: created.deliverableType,
          title: created.title,
          version: created.version,
          fileName: created.fileName,
          mimeType: created.mimeType,
          fileSize: created.fileSize,
          uploadedBy: created.uploadedBy,
          uploadedByName: user.name,
          createdAt: created.createdAt.toISOString(),
          reviewStatus: created.reviewStatus,
          reviewedBy: null,
          reviewedByName: null,
          reviewedAt: null,
          reviewComment: null,
        },
      };
    });
  } catch (err) {
    await storage.remove(storageKey);
    throw err;
  }
}

/** Supervisor/manager accepts a version or requests a revision. */
export async function reviewDocument(
  db: DB,
  actor: PublicUser | null,
  input: ReviewDocumentInput,
): Promise<ProjectMutationResult<ProjectDocumentDTO>> {
  const user = assertPermission(actor, "documents:reviewSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  return db.transaction((tx): ProjectMutationResult<ProjectDocumentDTO> => {
    const doc = tx
      .select()
      .from(projectDocuments)
      .where(eq(projectDocuments.id, input.documentId))
      .get();
    if (!doc || doc.assignmentId !== input.projectId) {
      return { ok: false, error: "Livrable introuvable pour ce projet." };
    }
    const comment = input.comment ?? "";
    const check = checkDocumentReview(doc.reviewStatus, input.decision, comment);
    if (!check.ok) return { ok: false, error: check.error };

    const now = new Date();
    tx.update(projectDocuments)
      .set({
        reviewStatus: input.decision,
        reviewedBy: user.id,
        reviewedAt: now,
        reviewComment: comment,
      })
      .where(eq(projectDocuments.id, doc.id))
      .run();

    const accepted = input.decision === "accepted";
    notifyUsersSync(
      tx,
      ctx.memberIds,
      {
        type: accepted ? "document_accepted" : "document_revision_requested",
        title: `${accepted ? "Livrable accepté" : "Révision demandée"} : ${doc.title}`,
        body: `Votre livrable « ${doc.title} » (v${doc.version}) pour « ${ctx.row.subjectTitle} » a été ${
          accepted ? "accepté" : "renvoyé pour révision"
        }${comment ? ` : ${comment}` : "."}`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );

    return {
      ok: true,
      data: {
        id: doc.id,
        projectId: doc.assignmentId,
        milestoneId: doc.milestoneId,
        milestoneTitle: doc.milestoneId
          ? (tx
              .select({ title: projectMilestones.title })
              .from(projectMilestones)
              .where(eq(projectMilestones.id, doc.milestoneId))
              .get()?.title ?? null)
          : null,
        deliverableType: doc.deliverableType,
        title: doc.title,
        version: doc.version,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        uploadedBy: doc.uploadedBy,
        uploadedByName: ctx.peopleById.get(doc.uploadedBy)?.name ?? "",
        createdAt: doc.createdAt.toISOString(),
        reviewStatus: input.decision,
        reviewedBy: user.id,
        reviewedByName: user.name,
        reviewedAt: now.toISOString(),
        reviewComment: comment,
      },
    };
  });
}

/** Student requests a meeting with the assigned supervisor. */
export async function requestMeeting(
  db: DB,
  actor: PublicUser | null,
  input: RequestMeetingInput,
): Promise<ProjectMutationResult<ProjectMeetingDTO>> {
  const user = assertPermission(actor, "meetings:requestOwn");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertIsProjectMember(user, ctx.memberIds);
  if (ctx.row.supervisorId === null) {
    return {
      ok: false,
      error: "Aucun encadrant n'est affecté à ce projet pour le moment.",
    };
  }

  const proposedAt = parseProposedAtUtc(input.proposedAt);
  if (proposedAt.getTime() <= Date.now()) {
    return { ok: false, error: "La date proposée doit être dans le futur." };
  }

  return db.transaction((tx): ProjectMutationResult<ProjectMeetingDTO> => {
    const now = new Date();
    const [created] = tx
      .insert(projectMeetings)
      .values({
        assignmentId: input.projectId,
        requestedBy: user.id,
        requestedAt: now,
        proposedAt,
        agenda: input.agenda,
        location: input.location ?? "",
        status: "pending",
      })
      .returning()
      .all();
    notifyUsersSync(
      tx,
      [ctx.row.supervisorId],
      {
        type: "meeting_requested",
        title: `Demande de rendez-vous : ${ctx.row.subjectTitle}`,
        body: `${user.name} demande un rendez-vous le ${formatNotificationDateTime(proposedAt)} : ${input.agenda}`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );
    return {
      ok: true,
      data: {
        id: created.id,
        projectId: created.assignmentId,
        requestedBy: created.requestedBy,
        requestedByName: user.name,
        requestedAt: created.requestedAt.toISOString(),
        proposedAt: created.proposedAt.toISOString(),
        agenda: created.agenda,
        location: created.location,
        status: created.status,
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        responseNote: null,
      },
    };
  });
}

/** Supervisor/manager accepts or declines a meeting request. */
export async function decideMeeting(
  db: DB,
  actor: PublicUser | null,
  input: DecideMeetingInput,
): Promise<ProjectMutationResult<ProjectMeetingDTO>> {
  const user = assertPermission(actor, "meetings:manageSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  return db.transaction((tx): ProjectMutationResult<ProjectMeetingDTO> => {
    const meeting = tx
      .select()
      .from(projectMeetings)
      .where(eq(projectMeetings.id, input.meetingId))
      .get();
    if (!meeting || meeting.assignmentId !== input.projectId) {
      return { ok: false, error: "Demande de rendez-vous introuvable." };
    }
    const check = checkMeetingDecision(meeting.status);
    if (!check.ok) return { ok: false, error: check.error };

    const now = new Date();
    tx.update(projectMeetings)
      .set({
        status: input.decision,
        decidedBy: user.id,
        decidedAt: now,
        responseNote: input.responseNote ?? "",
      })
      .where(eq(projectMeetings.id, meeting.id))
      .run();

    const accepted = input.decision === "accepted";
    notifyUsersSync(
      tx,
      ctx.memberIds,
      {
        type: accepted ? "meeting_accepted" : "meeting_declined",
        title: `${accepted ? "Rendez-vous confirmé" : "Rendez-vous refusé"} : ${ctx.row.subjectTitle}`,
        body: `Votre demande de rendez-vous du ${formatNotificationDateTime(meeting.proposedAt)} a été ${
          accepted ? "confirmée" : "refusée"
        }${input.responseNote ? ` : ${input.responseNote}` : "."}`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );

    return {
      ok: true,
      data: {
        id: meeting.id,
        projectId: meeting.assignmentId,
        requestedBy: meeting.requestedBy,
        requestedByName: ctx.peopleById.get(meeting.requestedBy)?.name ?? "",
        requestedAt: meeting.requestedAt.toISOString(),
        proposedAt: meeting.proposedAt.toISOString(),
        agenda: meeting.agenda,
        location: meeting.location,
        status: input.decision,
        decidedBy: user.id,
        decidedByName: user.name,
        decidedAt: now.toISOString(),
        responseNote: input.responseNote ?? "",
      },
    };
  });
}

/** Supervisor/manager marks a confirmed meeting as completed. */
export async function completeMeeting(
  db: DB,
  actor: PublicUser | null,
  input: CompleteMeetingInput,
): Promise<ProjectMutationResult<ProjectMeetingDTO>> {
  const user = assertPermission(actor, "meetings:manageSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  return db.transaction((tx): ProjectMutationResult<ProjectMeetingDTO> => {
    const meeting = tx
      .select()
      .from(projectMeetings)
      .where(eq(projectMeetings.id, input.meetingId))
      .get();
    if (!meeting || meeting.assignmentId !== input.projectId) {
      return { ok: false, error: "Demande de rendez-vous introuvable." };
    }
    const check = checkMeetingCompletion(meeting.status);
    if (!check.ok) return { ok: false, error: check.error };

    tx.update(projectMeetings)
      .set({ status: "completed" })
      .where(eq(projectMeetings.id, meeting.id))
      .run();
    return {
      ok: true,
      data: {
        id: meeting.id,
        projectId: meeting.assignmentId,
        requestedBy: meeting.requestedBy,
        requestedByName: ctx.peopleById.get(meeting.requestedBy)?.name ?? "",
        requestedAt: meeting.requestedAt.toISOString(),
        proposedAt: meeting.proposedAt.toISOString(),
        agenda: meeting.agenda,
        location: meeting.location,
        status: "completed",
        decidedBy: meeting.decidedBy,
        decidedByName: meeting.decidedBy
          ? (ctx.peopleById.get(meeting.decidedBy)?.name ?? null)
          : null,
        decidedAt: meeting.decidedAt
          ? meeting.decidedAt.toISOString()
          : null,
        responseNote: meeting.responseNote,
      },
    };
  });
}

/** Supervisor/manager posts a general or document-linked comment/feedback. */
export async function createComment(
  db: DB,
  actor: PublicUser | null,
  input: CreateCommentInput,
): Promise<ProjectMutationResult<ProjectCommentDTO>> {
  const user = assertPermission(actor, "comments:createSupervised");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertCanSuperviseProject(user, { supervisorId: ctx.row.supervisorId });

  return db.transaction((tx): ProjectMutationResult<ProjectCommentDTO> => {
    let documentLabel: string | null = null;
    if (input.documentId) {
      const doc = tx
        .select({
          id: projectDocuments.id,
          assignmentId: projectDocuments.assignmentId,
          deliverableType: projectDocuments.deliverableType,
          version: projectDocuments.version,
        })
        .from(projectDocuments)
        .where(eq(projectDocuments.id, input.documentId))
        .get();
      if (!doc || doc.assignmentId !== input.projectId) {
        return { ok: false, error: "Livrable introuvable pour ce projet." };
      }
      documentLabel = `${DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v${doc.version}`;
    }
    const now = new Date();
    const [created] = tx
      .insert(projectComments)
      .values({
        assignmentId: input.projectId,
        authorId: user.id,
        documentId: input.documentId ?? null,
        body: input.body,
        addressed: false,
        createdAt: now,
      })
      .returning()
      .all();
    notifyUsersSync(
      tx,
      ctx.memberIds,
      {
        type: "comment_created",
        title: `Nouveau commentaire : ${ctx.row.subjectTitle}`,
        body: `${user.name} a publié un retour : ${input.body.slice(0, 240)}`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );
    return {
      ok: true,
      data: {
        id: created.id,
        projectId: created.assignmentId,
        authorId: created.authorId,
        authorName: user.name,
        documentId: created.documentId,
        documentLabel,
        body: created.body,
        addressed: false,
        addressedById: null,
        addressedByName: null,
        addressedAt: null,
        createdAt: created.createdAt.toISOString(),
      },
    };
  });
}

/** Student marks supervisor feedback as taken into account (one-way). */
export async function addressComment(
  db: DB,
  actor: PublicUser | null,
  input: AddressCommentInput,
): Promise<ProjectMutationResult<ProjectCommentDTO>> {
  const user = assertPermission(actor, "comments:addressOwn");
  const ctx = await requireProjectContext(db, actor, input.projectId);
  assertIsProjectMember(user, ctx.memberIds);

  return db.transaction((tx): ProjectMutationResult<ProjectCommentDTO> => {
    const comment = tx
      .select()
      .from(projectComments)
      .where(eq(projectComments.id, input.commentId))
      .get();
    if (!comment || comment.assignmentId !== input.projectId) {
      return { ok: false, error: "Commentaire introuvable pour ce projet." };
    }
    const check = checkCommentAddressing(
      comment.addressed,
      comment.authorId,
      user.id,
    );
    if (!check.ok) return { ok: false, error: check.error };

    const author = ctx.peopleById.get(comment.authorId);
    const isSupervisorFeedback =
      comment.authorId === ctx.row.supervisorId ||
      author?.role === "responsable" ||
      author?.role === "supervisor" ||
      author?.role === "teacher";
    if (!isSupervisorFeedback) {
      return {
        ok: false,
        error: "Seuls les retours de l'encadrant peuvent être marqués comme pris en compte.",
      };
    }

    const doc = comment.documentId
      ? tx
          .select({
            deliverableType: projectDocuments.deliverableType,
            version: projectDocuments.version,
          })
          .from(projectDocuments)
          .where(eq(projectDocuments.id, comment.documentId))
          .get()
      : undefined;

    const now = new Date();
    tx.update(projectComments)
      .set({ addressed: true, addressedById: user.id, addressedAt: now })
      .where(eq(projectComments.id, comment.id))
      .run();
    notifyUsersSync(
      tx,
      [comment.authorId],
      {
        type: "comment_addressed",
        title: `Retour pris en compte : ${ctx.row.subjectTitle}`,
        body: `${user.name} a marqué votre commentaire comme pris en compte.`,
        link: `/dashboard/projects/${input.projectId}`,
      },
      now,
    );
    return {
      ok: true,
      data: {
        id: comment.id,
        projectId: comment.assignmentId,
        authorId: comment.authorId,
        authorName: author?.name ?? "",
        documentId: comment.documentId,
        documentLabel: doc
          ? `${DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v${doc.version}`
          : null,
        body: comment.body,
        addressed: true,
        addressedById: user.id,
        addressedByName: user.name,
        addressedAt: now.toISOString(),
        createdAt: comment.createdAt.toISOString(),
      },
    };
  });
}
