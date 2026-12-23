import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { graduationJuryMembers, graduations, relations, users } from "~/db/schema";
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
import type { JuryRole } from "./graduation.constants";
import {
  downloadGraduationDocument,
  getGraduationDetail,
  listGraduations,
  publishGraduationResults,
  scheduleGraduation,
  submitEvaluation,
  submitFinalDossier,
  unscheduleGraduation,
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

  async function prepareReady(): Promise<string> {
    const submitted = await submitFinalDossier(db, alice, dossierInput());
    if (!submitted.ok) throw new Error(submitted.error);
    const graduationId = submitted.data.summary.id;
    const verified = await verifyDossier(db, manager, {
      graduationId,
      decision: "verified",
      comment: "",
    });
    if (!verified.ok) throw new Error(verified.error);
    return graduationId;
  }

  function scheduleInput(
    graduationId: string,
    overrides: Partial<{
      scheduledAt: string;
      durationMinutes: number;
      room: string;
      jury: Array<{ userId: string; role: JuryRole }>;
    }> = {},
  ) {
    return {
      graduationId,
      scheduledAt: overrides.scheduledAt ?? "2027-06-15T09:00",
      durationMinutes: overrides.durationMinutes ?? 60,
      room: overrides.room ?? "Salle A201",
      jury: overrides.jury ?? [
        { userId: manager.id, role: "president" as JuryRole },
        { userId: supervisor.id, role: "supervisor" as JuryRole },
        { userId: teacher.id, role: "examiner" as JuryRole },
      ],
    };
  }

  async function prepareScheduled(): Promise<string> {
    const graduationId = await prepareReady();
    const scheduled = await scheduleGraduation(db, manager, scheduleInput(graduationId));
    if (!scheduled.ok) throw new Error(scheduled.error);
    return graduationId;
  }

  function seedOtherSchedule(input: {
    scheduledAt: string;
    room: string;
    jury: Array<{ userId: string; role: JuryRole }>;
  }) {
    db.insert(graduations)
      .values({
        id: "other-graduation",
        assignmentId: secondProjectId,
        status: "scheduled",
        scheduledAt: new Date(`${input.scheduledAt}:00.000Z`),
        durationMinutes: 60,
        room: input.room,
      })
      .run();
    for (const member of input.jury) {
      db.insert(graduationJuryMembers)
        .values({
          graduationId: "other-graduation",
          userId: member.userId,
          role: member.role,
        })
        .run();
    }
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

  it("schedules a verified graduation with a compliant jury and enforces RBAC", async () => {
    const graduationId = await prepareReady();
    const managerDetail = await getGraduationDetail(db, manager, { graduationId });
    expect(managerDetail.capabilities.canSchedule).toBe(true);
    expect(managerDetail.juryCandidates.map((c) => c.id)).toEqual(
      expect.arrayContaining([manager.id, supervisor.id, teacher.id]),
    );
    expect(managerDetail.juryCandidates.map((c) => c.id)).not.toContain(alice.id);
    expect(
      (await getGraduationDetail(db, alice, { graduationId })).juryCandidates,
    ).toEqual([]);

    // Only the PFE manager may schedule.
    await expect(
      scheduleGraduation(db, null, scheduleInput(graduationId)),
    ).rejects.toThrow(UnauthorizedError);
    for (const actor of [alice, bob, outsider, supervisor, teacher]) {
      await expect(
        scheduleGraduation(db, actor, scheduleInput(graduationId)),
      ).rejects.toThrow(ForbiddenError);
    }

    // Invalid slot & jury compositions.
    expect(
      await scheduleGraduation(
        db,
        manager,
        scheduleInput(graduationId, { scheduledAt: "2020-01-01T09:00" }),
      ),
    ).toMatchObject({ ok: false, error: expect.stringContaining("futur") });
    expect(
      await scheduleGraduation(
        db,
        manager,
        scheduleInput(graduationId, { durationMinutes: 5 }),
      ),
    ).toMatchObject({ ok: false });
    expect(
      await scheduleGraduation(
        db,
        manager,
        scheduleInput(graduationId, {
          jury: [
            { userId: manager.id, role: "president" },
            { userId: supervisor.id, role: "supervisor" },
            { userId: alice.id, role: "examiner" },
          ],
        }),
      ),
    ).toMatchObject({ ok: false, error: expect.stringContaining("jury") });
    expect(
      await scheduleGraduation(
        db,
        manager,
        scheduleInput(graduationId, {
          jury: [
            { userId: manager.id, role: "president" },
            { userId: teacher.id, role: "supervisor" },
            { userId: supervisor.id, role: "examiner" },
          ],
        }),
      ),
    ).toMatchObject({ ok: false, error: expect.stringContaining("encadrant") });

    const scheduled = await scheduleGraduation(
      db,
      manager,
      scheduleInput(graduationId),
    );
    expect(scheduled.ok).toBe(true);
    if (!scheduled.ok) return;
    expect(scheduled.data.summary.status).toBe("scheduled");
    expect(scheduled.data.summary.scheduledAt).toBe("2027-06-15T09:00:00.000Z");
    expect(scheduled.data.summary.room).toBe("Salle A201");
    expect(scheduled.data.summary.durationMinutes).toBe(60);
    expect(scheduled.data.summary.juryCount).toBe(3);
    expect(scheduled.data.jury.map((m) => `${m.userId}:${m.role}`).sort()).toEqual([
      `${manager.id}:president`,
      `${supervisor.id}:supervisor`,
      `${teacher.id}:examiner`,
    ]);
    expect(scheduled.data.capabilities.canEvaluate).toBe(false); // manager is not an evaluator role
    expect(
      (await getGraduationDetail(db, teacher, { graduationId })).capabilities
        .canEvaluate,
    ).toBe(true);

    // Rescheduling replaces jury rows atomically.
    const rescheduled = await scheduleGraduation(
      db,
      manager,
      scheduleInput(graduationId, { room: "Salle B102", durationMinutes: 45 }),
    );
    expect(rescheduled.ok).toBe(true);
    if (!rescheduled.ok) return;
    expect(rescheduled.data.summary.room).toBe("Salle B102");
    expect(rescheduled.data.summary.durationMinutes).toBe(45);
    expect(rescheduled.data.summary.juryCount).toBe(3);

    // Cancel schedule back to ready.
    await expect(
      unscheduleGraduation(db, teacher, { graduationId }),
    ).rejects.toThrow(ForbiddenError);
    const unscheduled = await unscheduleGraduation(db, manager, { graduationId });
    expect(unscheduled.ok).toBe(true);
    if (!unscheduled.ok) return;
    expect(unscheduled.data.summary.status).toBe("ready");
    expect(unscheduled.data.summary.scheduledAt).toBeNull();
    expect(unscheduled.data.summary.room).toBeNull();
    expect(unscheduled.data.jury).toEqual([]);
    expect(
      await unscheduleGraduation(db, manager, { graduationId }),
    ).toMatchObject({ ok: false });
  });

  it("rejects room and jury schedule conflicts with other graduations", async () => {
    const graduationId = await prepareReady();
    const teacher2 = await makeUser("teacher", "teacher2", "Tarik Enseignant");
    const supervisor2 = await makeUser(
      "supervisor",
      "supervisor2",
      "Nadia Encadrante",
    );
    const manager2 = await makeUser("responsable", "manager2", "Youssef Admin");

    // Overlapping room (Salle A201) but disjoint jury.
    seedOtherSchedule({
      scheduledAt: "2027-06-15T09:30",
      room: "Salle A201",
      jury: [
        { userId: teacher2.id, role: "president" },
        { userId: supervisor2.id, role: "supervisor" },
        { userId: manager2.id, role: "examiner" },
      ],
    });
    expect(
      await scheduleGraduation(db, manager, scheduleInput(graduationId)),
    ).toMatchObject({ ok: false, error: expect.stringContaining("Conflit de salle") });

    // Different room, but teacher sits on both juries.
    db.update(graduations)
      .set({ room: "Salle B102" })
      .where(eq(graduations.id, "other-graduation"))
      .run();
    db.delete(graduationJuryMembers)
      .where(eq(graduationJuryMembers.graduationId, "other-graduation"))
      .run();
    for (const member of [
      { userId: teacher.id, role: "president" as JuryRole },
      { userId: supervisor2.id, role: "supervisor" as JuryRole },
      { userId: manager2.id, role: "examiner" as JuryRole },
    ]) {
      db.insert(graduationJuryMembers)
        .values({ graduationId: "other-graduation", ...member })
        .run();
    }
    expect(
      await scheduleGraduation(db, manager, scheduleInput(graduationId)),
    ).toMatchObject({ ok: false, error: expect.stringContaining("Conflit de jury") });

    // Back-to-back slot in the same room is allowed (half-open intervals).
    db.delete(graduationJuryMembers)
      .where(eq(graduationJuryMembers.graduationId, "other-graduation"))
      .run();
    for (const member of [
      { userId: teacher2.id, role: "president" as JuryRole },
      { userId: supervisor2.id, role: "supervisor" as JuryRole },
      { userId: manager2.id, role: "examiner" as JuryRole },
    ]) {
      db.insert(graduationJuryMembers)
        .values({ graduationId: "other-graduation", ...member })
        .run();
    }
    db.update(graduations)
      .set({ scheduledAt: new Date("2027-06-15T10:00:00.000Z") })
      .where(eq(graduations.id, "other-graduation"))
      .run();
    const adjacent = await scheduleGraduation(
      db,
      manager,
      scheduleInput(graduationId, { room: "Salle A201" }),
    );
    expect(adjacent.ok).toBe(true);
  });

  it("allows only assigned jury members to evaluate and upserts their score", async () => {
    const graduationId = await prepareReady();

    // Before scheduling, jury members are not assigned and have no access.
    await expect(
      submitEvaluation(db, teacher, {
        graduationId,
        score: 15,
        appreciation: "Bon travail.",
      }),
    ).rejects.toThrow(ForbiddenError);
    const scheduled = await scheduleGraduation(
      db,
      manager,
      scheduleInput(graduationId),
    );
    if (!scheduled.ok) throw new Error(scheduled.error);

    await expect(
      submitEvaluation(db, null, {
        graduationId,
        score: 15,
        appreciation: "Bon travail.",
      }),
    ).rejects.toThrow(UnauthorizedError);
    for (const actor of [alice, bob, outsider, manager]) {
      await expect(
        submitEvaluation(db, actor, {
          graduationId,
          score: 15,
          appreciation: "Bon travail.",
        }),
      ).rejects.toThrow(ForbiddenError);
    }
    expect(
      (await getGraduationDetail(db, teacher, { graduationId })).capabilities
        .canEvaluate,
    ).toBe(true);
    expect(
      (await getGraduationDetail(db, supervisor, { graduationId })).capabilities
        .canEvaluate,
    ).toBe(true);

    // Score bounds & mandatory appreciation.
    for (const score of [-1, 21]) {
      expect(
        await submitEvaluation(db, teacher, {
          graduationId,
          score,
          appreciation: "Appréciation.",
        }),
      ).toMatchObject({ ok: false });
    }
    expect(
      await submitEvaluation(db, teacher, {
        graduationId,
        score: 16,
        appreciation: "   ",
      }),
    ).toMatchObject({ ok: false });

    const first = await submitEvaluation(db, teacher, {
      graduationId,
      score: 16.5,
      appreciation: "Rapport solide et présentation claire.",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.evaluations).toHaveLength(1);
    expect(first.data.evaluations[0]).toMatchObject({
      name: teacher.name,
      role: "examiner",
      score: 16.5,
    });
    const firstSubmittedAt = first.data.evaluations[0]!.submittedAt;

    // Resubmission updates the same evaluation instead of duplicating it.
    const updated = await submitEvaluation(db, teacher, {
      graduationId,
      score: 14,
      appreciation: "Présentation perfectible.",
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.summary.evaluationCount).toBe(1);
    expect(updated.data.evaluations).toHaveLength(1);
    expect(updated.data.evaluations[0]).toMatchObject({
      score: 14,
      appreciation: "Présentation perfectible.",
      submittedAt: firstSubmittedAt,
    });

    // Another jury member's evaluation is visible to the manager, not to peers.
    const second = await submitEvaluation(db, supervisor, {
      graduationId,
      score: 18,
      appreciation: "Excellent travail d'équipe.",
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.data.summary.evaluationCount).toBe(2);
    expect(second.data.evaluations.map((e) => e.score)).toEqual([18]);
    const forManager = await getGraduationDetail(db, manager, { graduationId });
    expect(forManager.evaluations.map((e) => e.score).sort()).toEqual([14, 18]);

    const forTeacher = await getGraduationDetail(db, teacher, { graduationId });
    expect(forTeacher.evaluations.map((e) => e.name)).toEqual([teacher.name]);
    const forStudent = await getGraduationDetail(db, alice, { graduationId });
    expect(forStudent.evaluations).toEqual([]);
    // Dossier downloads remain limited to the submitted report + presentation.
    expect(
      await downloadGraduationDocument(
        db,
        teacher,
        { graduationId, documentId: otherDocId },
        storage,
      ),
    ).toBeNull();
  });

  it("locks planning and cancellation once a jury evaluation exists", async () => {
    const graduationId = await prepareScheduled();
    const evaluation = await submitEvaluation(db, teacher, {
      graduationId,
      score: 12,
      appreciation: "Dossier conforme.",
    });
    expect(evaluation.ok).toBe(true);

    expect(
      await scheduleGraduation(db, manager, scheduleInput(graduationId)),
    ).toMatchObject({ ok: false, error: expect.stringContaining("évaluations") });
    expect(
      await unscheduleGraduation(db, manager, { graduationId }),
    ).toMatchObject({ ok: false, error: expect.stringContaining("évaluations") });
  });

  it("publishes results after all jury evaluations and exposes them", async () => {
    const graduationId = await prepareScheduled();

    // RBAC / preconditions.
    await expect(
      publishGraduationResults(db, null, {
        graduationId,
        deliberation: "Décision du jury.",
      }),
    ).rejects.toThrow(UnauthorizedError);
    for (const actor of [alice, supervisor, teacher]) {
      await expect(
        publishGraduationResults(db, actor, {
          graduationId,
          deliberation: "Décision du jury.",
        }),
      ).rejects.toThrow(ForbiddenError);
    }
    expect(
      await publishGraduationResults(db, manager, {
        graduationId,
        deliberation: "Décision du jury.",
      }),
    ).toMatchObject({ ok: false, error: expect.stringContaining("évaluation") });

    // Only 2/3 evaluations submitted (all jury members must evaluate).
    // Default jury: manager president, supervisor supervisor, teacher examiner.
    // Manager role has no defenses:evaluate permission, so use a teacher president
    // for this test by rescheduling with evaluatable jury members.
    const teacherPresident = await makeUser(
      "teacher",
      "teacher-president",
      "Nadia Présidente",
    );
    const rescheduled = await scheduleGraduation(
      db,
      manager,
      scheduleInput(graduationId, {
        jury: [
          { userId: teacherPresident.id, role: "president" },
          { userId: supervisor.id, role: "supervisor" },
          { userId: teacher.id, role: "examiner" },
        ],
      }),
    );
    expect(rescheduled.ok).toBe(true);

    const beforePublish = await getGraduationDetail(db, alice, { graduationId });
    expect(beforePublish.summary.result).toBeNull();
    expect(beforePublish.summary.averageScore).toBeNull();
    expect(beforePublish.deliberation).toBeNull();

    expect(
      await submitEvaluation(db, teacherPresident, {
        graduationId,
        score: 15,
        appreciation: "Travail rigoureux.",
      }),
    ).toMatchObject({ ok: true });
    expect(
      await submitEvaluation(db, supervisor, {
        graduationId,
        score: 14,
        appreciation: "Bon suivi.",
      }),
    ).toMatchObject({ ok: true });
    expect(
      await publishGraduationResults(db, manager, {
        graduationId,
        deliberation: "Décision du jury.",
      }),
    ).toMatchObject({ ok: false, error: expect.stringContaining("évaluation") });

    expect(
      await submitEvaluation(db, teacher, {
        graduationId,
        score: 16,
        appreciation: "Soutenance claire.",
      }),
    ).toMatchObject({ ok: true });

    const published = await publishGraduationResults(db, manager, {
      graduationId,
      deliberation: "Projet solide, soutenance convaincante.",
    });
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.data.summary.status).toBe("published");
    expect(published.data.summary.result).toBe("admitted");
    expect(published.data.summary.averageScore).toBe(15);
    expect(published.data.summary.publishedAt).toBeTruthy();
    expect(published.data.deliberation).toBe("Projet solide, soutenance convaincante.");
    expect(published.data.publishedByName).toBe(manager.name);
    expect(published.data.capabilities.canPublishResults).toBe(false);
    expect(published.data.capabilities.canEvaluate).toBe(false);
    expect(published.data.evaluations.map((e) => e.score).sort()).toEqual([14, 15, 16]);

    // Results are visible on list and detail; no further mutations.
    const listed = await listGraduations(db, alice);
    expect(listed[0]).toMatchObject({
      id: graduationId,
      status: "published",
      result: "admitted",
      averageScore: 15,
    });
    const detailForStudent = await getGraduationDetail(db, alice, { graduationId });
    expect(detailForStudent.summary.result).toBe("admitted");
    expect(detailForStudent.deliberation).toBe("Projet solide, soutenance convaincante.");

    expect(
      await publishGraduationResults(db, manager, {
        graduationId,
        deliberation: "Encore.",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await submitEvaluation(db, teacher, {
        graduationId,
        score: 10,
        appreciation: "Trop tard.",
      }),
    ).toMatchObject({ ok: false });
  });
});
