import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { graduationJuryMembers, relations, users } from "~/db/schema";
import { setSubjectPublished, validateSubject } from "~/subjects/subjects.service.server";
import { createSubject } from "~/subjects/subjects.service.server";
import {
  createTeam,
  inviteStudent,
  respondToInvitation,
} from "~/teams/teams.service.server";
import { reviewApplication, submitApplication } from "~/applications/applications.service.server";
import {
  assignSupervisor,
  listAssignments,
  removeSupervisor,
} from "~/assignments/assignments.service.server";
import { reviewDocument, uploadDocument } from "~/projects/projects.service.server";
import type { DocumentStorage } from "~/projects/documentStorage.server";
import {
  downloadGraduationDocument,
  getGraduationDetail,
  listGraduations,
  submitFinalDossier,
  verifyDossier,
} from "./graduations.service.server";

/**
 * Module 5 — integration tests for the graduation dossier (Tasks 3).
 *
 * Replays the real migration files onto an in-memory SQLite database and
 * builds a real Modules 2 → 3 → 4 chain before exercising Module 5.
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

describe("Module 5 — graduation dossier service", () => {
  let db: DB;
  let closeDb: () => void;
  let storage: ReturnType<typeof memoryStorage>;
  let alice: PublicUser;
  let bob: PublicUser;
  let outsider: PublicUser;
  let supervisor: PublicUser;
  let teacher: PublicUser;
  let manager: PublicUser;
  let projectId: string;
  let secondProjectId: string;
  let reportId: string;
  let presentationId: string;
  let otherDocId: string;

  async function makeUser(
    role: Role,
    id: string,
    name: string,
  ): Promise<PublicUser> {
    const [row] = await db
      .insert(users)
      .values({
        id,
        email: `${id}@univ.edu`,
        name,
        role,
        isActive: true,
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

  async function addDocument(
    deliverableType: "report" | "presentation" | "other",
    title: string,
    fileName: string,
  ) {
    const result = await uploadDocument(
      db,
      alice,
      {
        projectId,
        deliverableType,
        title,
        milestoneId: null,
        fileName,
        mimeType: "application/pdf",
        fileSize: FILE_BYTES.length,
      },
      FILE_BYTES,
      storage,
    );
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }

  async function acceptDocument(documentId: string) {
    const result = await reviewDocument(db, supervisor, {
      projectId,
      documentId,
      decision: "accepted",
      comment: "",
    });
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
    teacher = await makeUser("teacher", "teacher1", "Karim Enseignant");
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

    // Second accepted assignment for manager-wide visibility checks.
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
    await reviewApplication(db, manager, {
      applicationId: app2.application.id,
      decision: "accepted",
      comment: "",
    });
    const assignments2 = await listAssignments(db, manager);
    secondProjectId = assignments2.find((a) => a.id !== projectId)!.id;

    const report = await addDocument("report", "Rapport final", "rapport.pdf");
    const presentation = await addDocument(
      "presentation",
      "Présentation finale",
      "slides.pdf",
    );
    const other = await addDocument("other", "Annexes", "annexes.pdf");
    await acceptDocument(report.id);
    await acceptDocument(presentation.id);
    await acceptDocument(other.id);
    reportId = report.id;
    presentationId = presentation.id;
    otherDocId = other.id;
  });

  afterEach(() => closeDb());

  function dossierInput(overrides: Partial<{
    projectId: string;
    reportDocumentId: string;
    presentationDocumentId: string;
    repositoryUrl: string | null;
    jiraBoardUrl: string | null;
    notes: string;
  }> = {}) {
    return {
      projectId: overrides.projectId ?? projectId,
      reportDocumentId: overrides.reportDocumentId ?? reportId,
      presentationDocumentId: overrides.presentationDocumentId ?? presentationId,
      repositoryUrl: overrides.repositoryUrl ?? "https://github.com/univ/pfe",
      jiraBoardUrl: overrides.jiraBoardUrl ?? null,
      notes: overrides.notes ?? "Dossier complet.",
    };
  }

  it("requires authentication and graduation-related permissions", async () => {
    await expect(listGraduations(db, null)).rejects.toThrow(UnauthorizedError);
    await expect(
      submitFinalDossier(db, null, dossierInput()),
    ).rejects.toThrow(UnauthorizedError);
    await expect(
      submitFinalDossier(db, outsider, dossierInput()),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      submitFinalDossier(db, manager, dossierInput()),
    ).rejects.toThrow(ForbiddenError);
  });

  it("scopes visible graduations by ownership", async () => {
    const asAlice = await listGraduations(db, alice);
    expect(asAlice).toHaveLength(1);
    expect(asAlice[0]?.projectId).toBe(projectId);
    expect(asAlice[0]?.status).toBe("draft");

    const asTeacher = await listGraduations(db, teacher);
    expect(asTeacher).toHaveLength(0);

    const asSupervisor = await listGraduations(db, supervisor);
    expect(asSupervisor).toHaveLength(1);
    expect(asSupervisor[0]?.projectId).toBe(projectId);

    const asManager = await listGraduations(db, manager);
    expect(asManager).toHaveLength(2);
    expect(asManager.map((g) => g.projectId)).toContain(secondProjectId);

    // Listing is idempotent (one graduation row per assignment).
    expect(await listGraduations(db, manager)).toHaveLength(2);
  });

  it("enforces final dossier completeness on submission", async () => {
    const noSupervisor = await removeSupervisor(db, manager, {
      assignmentId: projectId,
    });
    if (!noSupervisor.ok) throw new Error(noSupervisor.error);
    const missingSupervisor = await submitFinalDossier(db, alice, dossierInput());
    expect(missingSupervisor).toMatchObject({ ok: false });
    const reassigned = await assignSupervisor(db, manager, {
      assignmentId: projectId,
      supervisorId: supervisor.id,
    });
    if (!reassigned.ok) throw new Error(reassigned.error);

    // Wrong deliverable type / pending review.
    const wrongType = await submitFinalDossier(
      db,
      alice,
      dossierInput({ reportDocumentId: presentationId }),
    );
    expect(wrongType).toMatchObject({ ok: false });

    const pending = await addDocument("report", "Rapport v2", "rapport2.pdf");
    const pendingSubmission = await submitFinalDossier(db, alice, dossierInput());
    expect(pendingSubmission).toMatchObject({ ok: false });
    await acceptDocument(pending.id);

    // A document from another project is rejected by project ownership.
    await expect(
      submitFinalDossier(db, alice, dossierInput({ projectId: secondProjectId })),
    ).rejects.toThrow(ForbiddenError);
  });

  it("submits, verifies and freezes the dossier via the manager", async () => {
    const submitted = await submitFinalDossier(db, alice, dossierInput());
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.data.summary.status).toBe("submitted");
    expect(submitted.data.dossier.reportDocumentId).toBe(reportId);
    expect(submitted.data.dossier.presentationDocumentId).toBe(presentationId);
    expect(submitted.data.dossier.submittedByName).toBe("Alice Étudiante");
    expect(submitted.data.capabilities.canSubmitDossier).toBe(true);
    expect(submitted.data.capabilities.canVerifyDossier).toBe(false);
    expect(submitted.data.candidateDocuments).toHaveLength(3);

    const graduationId = submitted.data.summary.id;
    const detail = await getGraduationDetail(db, manager, { graduationId });
    expect(detail.capabilities.canVerifyDossier).toBe(true);

    // Correction requires a comment.
    const missingComment = await verifyDossier(db, manager, {
      graduationId,
      decision: "correction_requested",
      comment: "  ",
    });
    expect(missingComment).toMatchObject({ ok: false });
    const correction = await verifyDossier(db, manager, {
      graduationId,
      decision: "correction_requested",
      comment: "Merci d'ajouter les annexes.",
    });
    expect(correction.ok).toBe(true);
    if (!correction.ok) return;
    expect(correction.data.summary.status).toBe("correction_requested");
    expect(correction.data.dossier.correctionComment).toBe(
      "Merci d'ajouter les annexes.",
    );

    // Student resubmits with Jira link, then manager verifies.
    const resubmitted = await submitFinalDossier(
      db,
      bob,
      dossierInput({ jiraBoardUrl: "https://jira.univ.edu/boards/1" }),
    );
    expect(resubmitted.ok).toBe(true);
    const verified = await verifyDossier(db, manager, {
      graduationId,
      decision: "verified",
      comment: "",
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.data.summary.status).toBe("ready");
    expect(verified.data.dossier.correctionComment).toBeNull();
    expect(verified.data.dossier.verifiedByName).toBe("Mohamed Responsable");

    // Dossier is frozen once verified.
    expect(await submitFinalDossier(db, alice, dossierInput())).toMatchObject({
      ok: false,
    });
    expect(
      await verifyDossier(db, manager, { graduationId, decision: "verified" }),
    ).toMatchObject({ ok: false });
  });

  it("restricts jury downloads to the submitted dossier documents", async () => {
    const submitted = await submitFinalDossier(db, alice, dossierInput());
    if (!submitted.ok) throw new Error(submitted.error);
    const graduationId = submitted.data.summary.id;

    // Team & manager can read accepted project documents.
    const asTeam = await downloadGraduationDocument(
      db,
      alice,
      { graduationId, documentId: otherDocId },
      storage,
    );
    expect(asTeam?.contentBase64).toBe(
      Buffer.from(FILE_BYTES).toString("base64"),
    );

    // Assign teacher to the jury (normally done at scheduling, Task 4).
    db.insert(graduationJuryMembers)
      .values({ graduationId, userId: teacher.id, role: "examiner" })
      .run();

    const asJury = await downloadGraduationDocument(
      db,
      teacher,
      { graduationId, documentId: reportId },
      storage,
    );
    expect(asJury?.fileName).toBe("rapport.pdf");
    expect(
      await downloadGraduationDocument(
        db,
        teacher,
        { graduationId, documentId: otherDocId },
        storage,
      ),
    ).toBeNull();
    expect(
      await downloadGraduationDocument(
        db,
        manager,
        { graduationId, documentId: presentationId },
        storage,
      ),
    ).toBeTruthy();

    const listForJury = await listGraduations(db, teacher);
    expect(listForJury.map((g) => g.id)).toEqual([graduationId]);
    const detailForJury = await getGraduationDetail(db, teacher, { graduationId });
    expect(detailForJury.evaluations).toEqual([]);
    await expect(
      getGraduationDetail(db, outsider, { graduationId }),
    ).rejects.toThrow(ForbiddenError);
  });
});
