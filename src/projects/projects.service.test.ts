import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { relations, users } from "~/db/schema";
import {
  createSubject,
  setSubjectPublished,
  validateSubject,
} from "~/subjects/subjects.service.server";
import {
  createTeam,
  inviteStudent,
  respondToInvitation,
} from "~/teams/teams.service.server";
import {
  reviewApplication,
  submitApplication,
} from "~/applications/applications.service.server";
import {
  assignSupervisor,
  listAssignments,
} from "~/assignments/assignments.service.server";
import type { DocumentStorage } from "./documentStorage.server";
import {
  checkCommentAddressing,
  checkDocumentReview,
  checkDocumentUpload,
  checkMeetingCompletion,
  checkMeetingDecision,
  computeProgress,
  documentStorageKey,
  hasAllowedExtension,
  nextDocumentVersion,
  parseDueDateEndOfUtcDay,
  parseProposedAtUtc,
  sanitizeFileName,
} from "./projects.logic";
import {
  addressComment,
  completeMeeting,
  createComment,
  createMilestone,
  decideMeeting,
  deleteMilestone,
  downloadDocument,
  getProject,
  listProjects,
  requestMeeting,
  reviewDocument,
  updateMilestone,
  updateMilestoneStatus,
  uploadDocument,
} from "./projects.service.server";

/**
 * Module 4 — integration tests for PFE monitoring & supervision.
 *
 * Uses the real Modules 2–3 chain on an in-memory SQLite database created
 * from the real migration files, plus an in-memory document storage stub.
 */

function createTestDb(): { db: DB; close: () => void } {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  const migrationsDir = join(process.cwd(), "drizzle", "migrations");
  const dirs = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const dir of dirs) {
    const sql = readFileSync(join(migrationsDir, dir, "migration.sql"), "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();
      if (trimmed) sqlite.exec(trimmed);
    }
  }
  const db: DB = drizzle({ client: sqlite, relations });
  return { db, close: () => sqlite.close() };
}

function memoryStorage(): DocumentStorage & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    async save(key, bytes) {
      files.set(key, bytes.slice());
    },
    async read(key) {
      const bytes = files.get(key);
      if (!bytes) throw new Error("Fichier introuvable.");
      return bytes.slice();
    },
    async remove(key) {
      files.delete(key);
    },
  };
}

const SUBJECT_INPUT = {
  title: "Plateforme de gestion des PFE",
  description: "Concevoir une plateforme web pour gérer les projets de fin d'études.",
  domain: "Informatique",
  specialization: "Génie logiciel",
  keywords: "web, gestion",
  supervisorName: "Karim Enseignant",
  supervisionInfo: "Réunions hebdomadaires.",
  availablePlaces: 2,
};

const FILE_BYTES = new TextEncoder().encode("%PDF-1.4 contenu de test");
const FUTURE_DATE = "2099-06-15";
const FUTURE_MEETING = "2099-06-15T10:30";
const PAST_DATE = "2020-01-01";

describe("Module 4 — pure logic", () => {
  it("derives progress state and percentages from milestones", () => {
    const now = new Date("2026-06-01T12:00:00.000Z");
    expect(computeProgress([], now)).toMatchObject({
      milestoneCount: 0,
      progressPercent: 0,
      state: "not_started",
      nextDeadline: null,
    });
    const progress = computeProgress(
      [
        { status: "completed", dueAt: new Date("2026-05-01T23:59:59.999Z") },
        { status: "in_progress", dueAt: new Date("2026-06-10T23:59:59.999Z") },
        { status: "not_started", dueAt: new Date("2026-07-01T23:59:59.999Z") },
      ],
      now,
    );
    expect(progress).toMatchObject({
      milestoneCount: 3,
      completedMilestoneCount: 1,
      overdueMilestoneCount: 0,
      progressPercent: 33,
      state: "in_progress",
      nextDeadline: "2026-06-10T23:59:59.999Z",
    });
    expect(
      computeProgress(
        [{ status: "in_progress", dueAt: new Date("2026-05-01T23:59:59.999Z") }],
        now,
      ).state,
    ).toBe("at_risk");
    expect(
      computeProgress(
        [{ status: "completed", dueAt: new Date("2026-05-01T23:59:59.999Z") }],
        now,
      ).state,
    ).toBe("completed");
  });

  it("parses UTC deadlines and meeting proposals", () => {
    expect(parseDueDateEndOfUtcDay(FUTURE_DATE).toISOString()).toBe(
      "2099-06-15T23:59:59.999Z",
    );
    expect(parseProposedAtUtc(FUTURE_MEETING).toISOString()).toBe(
      "2099-06-15T10:30:00.000Z",
    );
  });

  it("sanitizes file names and keeps storage keys inside their project", () => {
    expect(sanitizeFileName("../../rapport final.pdf")).toBe("rapport_final.pdf");
    expect(hasAllowedExtension("RAPPORT.PDF")).toBe(true);
    expect(hasAllowedExtension("malware.exe")).toBe(false);
    expect(documentStorageKey("p/../1", "doc-1", "../rapport.pdf")).toBe(
      "p1/doc-1-rapport.pdf",
    );
    expect(nextDocumentVersion([1, 3, 2])).toBe(4);
    expect(nextDocumentVersion([])).toBe(1);
  });

  it("enforces upload/review/meeting/comment invariants", () => {
    const base = {
      milestoneExists: true,
      milestoneBelongsToProject: true,
      fileName: "rapport.pdf",
      fileSize: FILE_BYTES.length,
      bytesLength: FILE_BYTES.length,
    };
    expect(checkDocumentUpload(base)).toEqual({ ok: true });
    expect(
      checkDocumentUpload({ ...base, fileName: "script.sh" }).ok,
    ).toBe(false);
    expect(checkDocumentUpload({ ...base, bytesLength: 3 }).ok).toBe(false);
    expect(
      checkDocumentUpload({ ...base, milestoneBelongsToProject: false }).ok,
    ).toBe(false);
    expect(
      checkDocumentReview("pending", "revision_requested", "").ok,
    ).toBe(false);
    expect(
      checkDocumentReview("accepted", "revision_requested", "À corriger").ok,
    ).toBe(false);
    expect(checkMeetingDecision("pending").ok).toBe(true);
    expect(checkMeetingDecision("accepted").ok).toBe(false);
    expect(checkMeetingCompletion("accepted").ok).toBe(true);
    expect(checkMeetingCompletion("declined").ok).toBe(false);
    expect(checkCommentAddressing(false, "supervisor1", "alice").ok).toBe(true);
    expect(checkCommentAddressing(true, "supervisor1", "alice").ok).toBe(false);
    expect(checkCommentAddressing(false, "alice", "alice").ok).toBe(false);
  });
});

describe("Module 4 — projects service", () => {
  let db: DB;
  let closeDb: () => void;
  let storage: DocumentStorage & { files: Map<string, Uint8Array> };
  let alice: PublicUser;
  let bob: PublicUser;
  let outsider: PublicUser;
  let otherSupervisor: PublicUser;
  let supervisor: PublicUser;
  let manager: PublicUser;
  let projectId: string;
  let secondProjectId: string;

  async function makeUser(
    role: Role,
    id: string,
    name: string,
    isActive = true,
  ): Promise<PublicUser> {
    const [row] = await db
      .insert(users)
      .values({
        id,
        email: `${id}@univ.edu`,
        name,
        role,
        isActive,
        passwordHash: "test-hash",
      })
      .returning();
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      isActive: row.isActive,
    };
  }

  async function addMilestone(
    title: string,
    dueDate = FUTURE_DATE,
    actor: PublicUser = supervisor,
    project: string = projectId,
  ) {
    const result = await createMilestone(db, actor, {
      projectId: project,
      title,
      description: "",
      dueDate,
    });
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }

  async function addDocument(
    actor: PublicUser = alice,
    overrides: Partial<{
      projectId: string;
      deliverableType: "report" | "technical" | "presentation" | "other";
      title: string;
      milestoneId: string | null;
      fileName: string;
      bytes: Uint8Array;
    }> = {},
  ) {
    const bytes = overrides.bytes ?? FILE_BYTES;
    const result = await uploadDocument(
      db,
      actor,
      {
        projectId: overrides.projectId ?? projectId,
        deliverableType: overrides.deliverableType ?? "report",
        title: overrides.title ?? "Rapport intermédiaire",
        milestoneId: overrides.milestoneId ?? null,
        fileName: overrides.fileName ?? "rapport.pdf",
        mimeType: "application/pdf",
        fileSize: bytes.length,
      },
      bytes,
      storage,
    );
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }

  beforeEach(async () => {
    const ctx = createTestDb();
    db = ctx.db;
    closeDb = ctx.close;
    storage = memoryStorage();
    alice = await makeUser("student", "alice", "Alice Étudiante");
    bob = await makeUser("student", "bob", "Bob Étudiant");
    outsider = await makeUser("student", "outsider", "Hors Équipe");
    supervisor = await makeUser("supervisor", "supervisor1", "Sara Encadrante");
    otherSupervisor = await makeUser(
      "supervisor",
      "supervisor2",
      "Autre Encadrant",
    );
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");

    const subject = await createSubject(db, supervisor, SUBJECT_INPUT);
    if (!subject.ok) throw new Error(subject.error);
    await validateSubject(db, manager, {
      id: subject.subject.id,
      decision: "accepted",
      comment: "",
    });
    await setSubjectPublished(db, manager, {
      id: subject.subject.id,
      published: true,
    });

    const team = await createTeam(db, alice, { name: "Binôme 1" });
    if (!team.ok) throw new Error(team.error);
    const inv = await inviteStudent(db, alice, {
      teamId: team.team.id,
      inviteeId: bob.id,
    });
    if (!inv.ok) throw new Error(inv.error);
    await respondToInvitation(db, bob, {
      invitationId: inv.invitation.id,
      decision: "accepted",
    });

    const app = await submitApplication(db, alice, {
      subjectId: subject.subject.id,
      message: "",
    });
    if (!app.ok) throw new Error(app.error);
    const reviewed = await reviewApplication(db, manager, {
      applicationId: app.application.id,
      decision: "accepted",
      comment: "",
    });
    if (!reviewed.ok) throw new Error(reviewed.error);

    const assignments = await listAssignments(db, manager);
    projectId = assignments[0]!.id;
    const assigned = await assignSupervisor(db, manager, {
      assignmentId: projectId,
      supervisorId: supervisor.id,
    });
    if (!assigned.ok) throw new Error(assigned.error);

    // Second project (same subject, different team) for cross-project checks.
    const carol = await makeUser("student", "carol", "Carol Étudiante");
    const dave = await makeUser("student", "dave", "Dave Étudiant");
    const team2 = await createTeam(db, carol, { name: "Binôme 2" });
    if (!team2.ok) throw new Error(team2.error);
    const inv2 = await inviteStudent(db, carol, {
      teamId: team2.team.id,
      inviteeId: dave.id,
    });
    if (!inv2.ok) throw new Error(inv2.error);
    await respondToInvitation(db, dave, {
      invitationId: inv2.invitation.id,
      decision: "accepted",
    });
    const app2 = await submitApplication(db, carol, {
      subjectId: subject.subject.id,
      message: "",
    });
    if (!app2.ok) throw new Error(app2.error);
    const reviewed2 = await reviewApplication(db, manager, {
      applicationId: app2.application.id,
      decision: "accepted",
      comment: "",
    });
    if (!reviewed2.ok) throw new Error(reviewed2.error);
    const assignments2 = await listAssignments(db, manager);
    secondProjectId = assignments2.find((a) => a.id !== projectId)!.id;
  });

  afterEach(() => closeDb());

  describe("project visibility & capabilities", () => {
    it("scopes project list and detail to members, assigned supervisor, and manager", async () => {
      expect((await listProjects(db, alice)).map((p) => p.id)).toEqual([projectId]);
      expect((await listProjects(db, bob)).map((p) => p.id)).toEqual([projectId]);
      expect((await listProjects(db, supervisor)).map((p) => p.id)).toEqual([
        projectId,
      ]);
      expect((await listProjects(db, manager)).map((p) => p.id).sort()).toEqual(
        [projectId, secondProjectId].sort(),
      );
      expect(await listProjects(db, outsider)).toEqual([]);
      expect(await listProjects(db, otherSupervisor)).toEqual([]);

      await expect(getProject(db, null, { projectId })).rejects.toBeInstanceOf(
        UnauthorizedError,
      );
      await expect(
        getProject(db, outsider, { projectId }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        getProject(db, otherSupervisor, { projectId }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const studentView = await getProject(db, alice, { projectId });
      expect(studentView.capabilities).toMatchObject({
        canUpdateProgress: true,
        canManageMilestones: false,
        canUploadDocuments: true,
        canReviewDocuments: false,
        canRequestMeeting: true,
        canManageMeetings: false,
        canComment: false,
        canAddressComments: true,
      });
      const supervisorView = await getProject(db, supervisor, { projectId });
      expect(supervisorView.capabilities).toMatchObject({
        canUpdateProgress: true,
        canManageMilestones: true,
        canUploadDocuments: false,
        canReviewDocuments: true,
        canRequestMeeting: false,
        canManageMeetings: true,
        canComment: true,
        canAddressComments: false,
      });
    });
  });

  describe("milestones & progress", () => {
    it("allows only the assigned supervisor/manager to define and edit milestones", async () => {
      const input = {
        projectId,
        title: "Cahier des charges",
        description: "Livrable initial",
        dueDate: FUTURE_DATE,
      };
      await expect(
        createMilestone(db, alice, input),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        createMilestone(db, otherSupervisor, input),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const created = await createMilestone(db, supervisor, input);
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.data.dueAt).toBe("2099-06-15T23:59:59.999Z");
      expect(created.data.createdByName).toBe("Sara Encadrante");

      await expect(
        updateMilestone(db, alice, {
          projectId,
          milestoneId: created.data.id,
          title: "Modifié par étudiant",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const updated = await updateMilestone(db, manager, {
        projectId,
        milestoneId: created.data.id,
        dueDate: "2099-07-01",
      });
      expect(updated.ok).toBe(true);
      if (updated.ok) expect(updated.data.dueAt).toBe("2099-07-01T23:59:59.999Z");

      // Cross-project milestone ids must be rejected.
      const foreign = await addMilestone("Jalon autre projet", FUTURE_DATE, manager, secondProjectId);
      const cross = await updateMilestone(db, supervisor, {
        projectId,
        milestoneId: foreign.id,
        title: "X",
      });
      expect(cross.ok).toBe(false);
    });

    it("lets students update progress while keeping supervisor management separate", async () => {
      const m1 = await addMilestone("Jalon 1", PAST_DATE);
      const m2 = await addMilestone("Jalon 2", FUTURE_DATE);
      await expect(
        updateMilestoneStatus(db, outsider, {
          projectId,
          milestoneId: m1.id,
          status: "completed",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        updateMilestoneStatus(db, otherSupervisor, {
          projectId,
          milestoneId: m1.id,
          status: "completed",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const listBefore = await listProjects(db, alice);
      expect(listBefore[0]).toMatchObject({
        state: "at_risk",
        overdueMilestoneCount: 1,
        progressPercent: 0,
      });

      const marked = await updateMilestoneStatus(db, bob, {
        projectId,
        milestoneId: m1.id,
        status: "completed",
      });
      expect(marked.ok).toBe(true);
      const detail = await getProject(db, alice, { projectId });
      expect(detail.summary).toMatchObject({
        state: "in_progress",
        completedMilestoneCount: 1,
        overdueMilestoneCount: 0,
        progressPercent: 50,
        nextDeadline: m2.dueAt,
      });

      const deleted = await deleteMilestone(db, supervisor, {
        projectId,
        milestoneId: m2.id,
      });
      expect(deleted.ok).toBe(true);
      const afterDelete = await getProject(db, alice, { projectId });
      expect(afterDelete.milestones).toHaveLength(1);
      expect((await listProjects(db, alice))[0]!.state).toBe("completed");
    });
  });

  describe("documentary versioning & validation", () => {
    it("stores immutable versions, downloads bytes, and enforces upload rules", async () => {
      const milestone = await addMilestone("Rapport intermédiaire");
      await expect(
        uploadDocument(
          db,
          outsider,
          {
            projectId,
            deliverableType: "report",
            title: "Rapport",
            milestoneId: milestone.id,
            fileName: "rapport.pdf",
            mimeType: "application/pdf",
            fileSize: FILE_BYTES.length,
          },
          FILE_BYTES,
          storage,
        ),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        uploadDocument(
          db,
          supervisor,
          {
            projectId,
            deliverableType: "report",
            title: "Rapport",
            milestoneId: null,
            fileName: "rapport.pdf",
            mimeType: "application/pdf",
            fileSize: FILE_BYTES.length,
          },
          FILE_BYTES,
          storage,
        ),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const v1 = await addDocument(alice, { milestoneId: milestone.id });
      const v2 = await addDocument(bob, {
        milestoneId: milestone.id,
        title: "Rapport révisé",
        bytes: new TextEncoder().encode("%PDF-1.4 v2"),
      });
      const techV1 = await addDocument(alice, { deliverableType: "technical" });
      expect([v1.version, v2.version, techV1.version]).toEqual([1, 2, 1]);
      expect(storage.files.size).toBe(3);

      const download = await downloadDocument(
        db,
        alice,
        { projectId, documentId: v2.id },
        storage,
      );
      expect(download?.fileName).toBe("rapport.pdf");
      expect(new TextDecoder().decode(Buffer.from(download!.contentBase64, "base64"))).toBe(
        "%PDF-1.4 v2",
      );
      await expect(
        downloadDocument(
          db,
          outsider,
          { projectId, documentId: v2.id },
          storage,
        ),
      ).rejects.toBeInstanceOf(ForbiddenError);

      // Reject bad extension, size mismatch and foreign milestone.
      const bad = await uploadDocument(
        db,
        alice,
        {
          projectId,
          deliverableType: "report",
          title: "Mauvais fichier",
          milestoneId: null,
          fileName: "virus.exe",
          mimeType: "application/octet-stream",
          fileSize: FILE_BYTES.length,
        },
        FILE_BYTES,
        storage,
      );
      expect(bad.ok).toBe(false);
      const sizeMismatch = await uploadDocument(
        db,
        alice,
        {
          projectId,
          deliverableType: "report",
          title: "Taille fausse",
          milestoneId: null,
          fileName: "rapport.pdf",
          mimeType: "application/pdf",
          fileSize: 999,
        },
        FILE_BYTES,
        storage,
      );
      expect(sizeMismatch.ok).toBe(false);
      expect(storage.files.size).toBe(3);

      // Invalid milestone for this project is rejected without writing bytes.
      const invalidMilestone = await uploadDocument(
        db,
        alice,
        {
          projectId,
          deliverableType: "report",
          title: "Jalon étranger",
          milestoneId: (await addMilestone("Autre projet", FUTURE_DATE, manager, secondProjectId)).id,
          fileName: "rapport.pdf",
          mimeType: "application/pdf",
          fileSize: FILE_BYTES.length,
        },
        FILE_BYTES,
        storage,
      );
      expect(invalidMilestone.ok).toBe(false);
      expect(storage.files.size).toBe(3);
    });

    it("allows only the assigned supervisor to accept or request revision", async () => {
      const doc = await addDocument();
      await expect(
        reviewDocument(db, alice, {
          projectId,
          documentId: doc.id,
          decision: "accepted",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        reviewDocument(db, otherSupervisor, {
          projectId,
          documentId: doc.id,
          decision: "accepted",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      // Revision requires a comment.
      const missingComment = await reviewDocument(db, supervisor, {
        projectId,
        documentId: doc.id,
        decision: "revision_requested",
        comment: "",
      });
      expect(missingComment.ok).toBe(false);

      const revised = await reviewDocument(db, supervisor, {
        projectId,
        documentId: doc.id,
        decision: "revision_requested",
        comment: "Veuillez détailler l'architecture.",
      });
      expect(revised.ok).toBe(true);
      if (revised.ok) {
        expect(revised.data.reviewStatus).toBe("revision_requested");
        expect(revised.data.reviewedByName).toBe("Sara Encadrante");
      }
      // One review per version (immutability of the decision).
      const doubleReview = await reviewDocument(db, manager, {
        projectId,
        documentId: doc.id,
        decision: "accepted",
      });
      expect(doubleReview.ok).toBe(false);

      const v2 = await addDocument();
      const accepted = await reviewDocument(db, supervisor, {
        projectId,
        documentId: v2.id,
        decision: "accepted",
        comment: "Bon travail.",
      });
      expect(accepted.ok).toBe(true);
      const detail = await getProject(db, alice, { projectId });
      expect(detail.summary.pendingReviewCount).toBe(0);
      expect(detail.documents).toHaveLength(2);
    });
  });

  describe("meetings", () => {
    it("supports request → accept → complete, with ownership checks", async () => {
      await expect(
        requestMeeting(db, outsider, {
          projectId,
          proposedAt: FUTURE_MEETING,
          agenda: "Avancement",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const past = await requestMeeting(db, alice, {
        projectId,
        proposedAt: "2020-01-01T10:00",
        agenda: "Réunion passée",
      });
      expect(past.ok).toBe(false);

      const request = await requestMeeting(db, bob, {
        projectId,
        proposedAt: FUTURE_MEETING,
        agenda: "Point d'avancement",
        location: "Salle B12",
      });
      expect(request.ok).toBe(true);
      if (!request.ok) return;
      expect(request.data.status).toBe("pending");
      expect(request.data.requestedByName).toBe("Bob Étudiant");

      await expect(
        decideMeeting(db, alice, {
          projectId,
          meetingId: request.data.id,
          decision: "accepted",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        decideMeeting(db, otherSupervisor, {
          projectId,
          meetingId: request.data.id,
          decision: "accepted",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const premature = await completeMeeting(db, supervisor, {
        projectId,
        meetingId: request.data.id,
      });
      expect(premature.ok).toBe(false);

      const accepted = await decideMeeting(db, supervisor, {
        projectId,
        meetingId: request.data.id,
        decision: "accepted",
        responseNote: "D'accord",
      });
      expect(accepted.ok).toBe(true);
      const doubleDecision = await decideMeeting(db, supervisor, {
        projectId,
        meetingId: request.data.id,
        decision: "declined",
      });
      expect(doubleDecision.ok).toBe(false);

      const completed = await completeMeeting(db, supervisor, {
        projectId,
        meetingId: request.data.id,
      });
      expect(completed.ok).toBe(true);
      if (completed.ok) expect(completed.data.status).toBe("completed");
    });
  });

  describe("comments & feedback follow-up", () => {
    it("lets supervisor comment and students mark feedback as addressed", async () => {
      const doc = await addDocument();
      await expect(
        createComment(db, alice, { projectId, body: "Question" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        createComment(db, otherSupervisor, { projectId, body: "Question" }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const comment = await createComment(db, supervisor, {
        projectId,
        body: "Ajouter le diagramme de classes.",
        documentId: doc.id,
      });
      expect(comment.ok).toBe(true);
      if (!comment.ok) return;
      expect(comment.data.documentLabel).toBe("Rapport v1");

      await expect(
        addressComment(db, outsider, {
          projectId,
          commentId: comment.data.id,
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const addressed = await addressComment(db, alice, {
        projectId,
        commentId: comment.data.id,
      });
      expect(addressed.ok).toBe(true);
      if (addressed.ok) {
        expect(addressed.data.addressed).toBe(true);
        expect(addressed.data.addressedByName).toBe("Alice Étudiante");
      }
      const repeated = await addressComment(db, bob, {
        projectId,
        commentId: comment.data.id,
      });
      expect(repeated.ok).toBe(false);

      const detail = await getProject(db, supervisor, { projectId });
      expect(detail.summary.unaddressedCommentCount).toBe(0);
      expect(detail.comments[0]!.documentLabel).toBe("Rapport v1");
    });
  });
});
