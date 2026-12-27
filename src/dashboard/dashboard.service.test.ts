import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { relations, users } from "~/db/schema";
import { assignSupervisor, listAssignments } from "~/assignments/assignments.service.server";
import { reviewApplication, submitApplication } from "~/applications/applications.service.server";
import {
  scheduleGraduation,
  submitFinalDossier,
  verifyDossier,
} from "~/graduations/graduations.service.server";
import type { DocumentStorage } from "~/projects/documentStorage.server";
import {
  createMilestone,
  reviewDocument,
  updateMilestoneStatus,
  uploadDocument,
} from "~/projects/projects.service.server";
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
  getManagerDashboard,
  getStudentDashboard,
  getSupervisorDashboard,
  getTeacherDashboard,
} from "./dashboard.service.server";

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

function memoryStorage(): DocumentStorage {
  const files = new Map<string, Uint8Array>();
  return {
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
  title: "Sujet de test",
  description: "Description du sujet de test pour le tableau de bord.",
  domain: "Informatique",
  specialization: "Génie logiciel",
  keywords: "dashboard, test",
  supervisorName: "Proposeur",
  supervisionInfo: "Réunions hebdomadaires.",
  availablePlaces: 2,
};

const FILE_BYTES = new TextEncoder().encode("%PDF-1.4 dashboard test");

describe("Module 6 — role-based dashboards", () => {
  let db: DB;
  let closeDb: () => void;
  let storage: DocumentStorage;
  let alice: PublicUser;
  let bob: PublicUser;
  let carol: PublicUser;
  let dave: PublicUser;
  let outsider: PublicUser;
  let teacher1: PublicUser;
  let teacher2: PublicUser;
  let supervisor1: PublicUser;
  let supervisor2: PublicUser;
  let manager: PublicUser;
  let project1Id: string;
  let project2Id: string;
  let graduationId: string;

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

  async function makePublishedSubject(owner: PublicUser, title: string) {
    const created = await createSubject(db, owner, {
      ...SUBJECT_INPUT,
      title,
      supervisorName: owner.name,
    });
    if (!created.ok) throw new Error(created.error);
    const validated = await validateSubject(db, manager, {
      id: created.subject.id,
      decision: "accepted",
      comment: "",
    });
    if (!validated.ok) throw new Error(validated.error);
    const published = await setSubjectPublished(db, manager, {
      id: created.subject.id,
      published: true,
    });
    if (!published.ok) throw new Error(published.error);
    return created.subject.id;
  }

  async function makeTeam(leader: PublicUser, partner: PublicUser, name: string) {
    const team = await createTeam(db, leader, { name });
    if (!team.ok) throw new Error(team.error);
    const invited = await inviteStudent(db, leader, {
      teamId: team.team.id,
      inviteeId: partner.id,
    });
    if (!invited.ok) throw new Error(invited.error);
    const accepted = await respondToInvitation(db, partner, {
      invitationId: invited.invitation.id,
      decision: "accepted",
    });
    if (!accepted.ok) throw new Error(accepted.error);
    return team.team;
  }

  async function applyAndAccept(leader: PublicUser, subjectId: string) {
    const applied = await submitApplication(db, leader, {
      subjectId,
      message: "",
    });
    if (!applied.ok) throw new Error(applied.error);
    const reviewed = await reviewApplication(db, manager, {
      applicationId: applied.application.id,
      decision: "accepted",
      comment: "",
    });
    if (!reviewed.ok) throw new Error(reviewed.error);
  }

  async function addAcceptedDocument(
    projectId: string,
    authors: PublicUser,
    reviewer: PublicUser,
    deliverableType: "report" | "presentation",
    title: string,
    fileName: string,
  ) {
    const uploaded = await uploadDocument(
      db,
      authors,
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
    if (!uploaded.ok) throw new Error(uploaded.error);
    const reviewed = await reviewDocument(db, reviewer, {
      projectId,
      documentId: uploaded.data.id,
      decision: "accepted",
      comment: "",
    });
    if (!reviewed.ok) throw new Error(reviewed.error);
    return uploaded.data.id;
  }

  beforeEach(async () => {
    const ctx = createTestDb();
    db = ctx.db;
    closeDb = ctx.close;
    storage = memoryStorage();

    alice = await makeUser("student", "alice", "Alice Étudiante");
    bob = await makeUser("student", "bob", "Bob Étudiant");
    carol = await makeUser("student", "carol", "Carol Étudiante");
    dave = await makeUser("student", "dave", "Dave Étudiant");
    outsider = await makeUser("student", "outsider", "Hors Équipe");
    teacher1 = await makeUser("teacher", "teacher1", "Karim Enseignant");
    teacher2 = await makeUser("teacher", "teacher2", "Nadia Enseignante");
    supervisor1 = await makeUser("supervisor", "supervisor1", "Sara Encadrante");
    supervisor2 = await makeUser("supervisor", "supervisor2", "Omar Encadrant");
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");

    const subject1Id = await makePublishedSubject(
      supervisor1,
      "Sujet encadrant 1",
    );
    const subject2Id = await makePublishedSubject(
      teacher1,
      "Sujet enseignant 1",
    );
    const subject3Id = await makePublishedSubject(
      teacher2,
      "Sujet enseignant 2",
    );

    // Pending proposals used by the teacher/manager dashboards.
    const teacherPending = await createSubject(db, teacher1, {
      ...SUBJECT_INPUT,
      title: "Sujet enseignant en attente",
      supervisorName: teacher1.name,
    });
    if (!teacherPending.ok) throw new Error(teacherPending.error);
    const pendingSubject = await createSubject(db, teacher2, {
      ...SUBJECT_INPUT,
      title: "Sujet en attente",
      supervisorName: teacher2.name,
    });
    if (!pendingSubject.ok) throw new Error(pendingSubject.error);

    await makeTeam(alice, bob, "Binôme Alpha");
    await makeTeam(carol, dave, "Binôme Beta");

    await applyAndAccept(alice, subject1Id);
    await applyAndAccept(carol, subject2Id);

    const assignments = await listAssignments(db, manager);
    project1Id = assignments.find(
      (assignment) => assignment.subjectTitle === "Sujet encadrant 1",
    )!.id;
    project2Id = assignments.find(
      (assignment) => assignment.subjectTitle === "Sujet enseignant 1",
    )!.id;

    const assigned1 = await assignSupervisor(db, manager, {
      assignmentId: project1Id,
      supervisorId: supervisor1.id,
    });
    if (!assigned1.ok) throw new Error(assigned1.error);
    const assigned2 = await assignSupervisor(db, manager, {
      assignmentId: project2Id,
      supervisorId: supervisor2.id,
    });
    if (!assigned2.ok) throw new Error(assigned2.error);

    // Project 1: one completed milestone so the student sees progress.
    const milestone = await createMilestone(db, supervisor1, {
      projectId: project1Id,
      title: "Livrable initial",
      description: "",
      dueDate: "2027-06-30",
    });
    if (!milestone.ok) throw new Error(milestone.error);
    const completed = await updateMilestoneStatus(db, alice, {
      projectId: project1Id,
      milestoneId: milestone.data.id,
      status: "completed",
    });
    if (!completed.ok) throw new Error(completed.error);

    // Project 1 graduation: dossier submitted, verified and scheduled.
    const reportId = await addAcceptedDocument(
      project1Id,
      alice,
      supervisor1,
      "report",
      "Rapport final",
      "rapport.pdf",
    );
    const presentationId = await addAcceptedDocument(
      project1Id,
      alice,
      supervisor1,
      "presentation",
      "Support de soutenance",
      "soutenance.pdf",
    );
    const dossier = await submitFinalDossier(db, alice, {
      projectId: project1Id,
      reportDocumentId: reportId,
      presentationDocumentId: presentationId,
      repositoryUrl: null,
      jiraBoardUrl: null,
      notes: "",
    });
    if (!dossier.ok) throw new Error(dossier.error);
    graduationId = dossier.data.summary.id;
    const verified = await verifyDossier(db, manager, {
      graduationId,
      decision: "verified",
      comment: "",
    });
    if (!verified.ok) throw new Error(verified.error);
    const scheduled = await scheduleGraduation(db, manager, {
      graduationId,
      scheduledAt: "2027-06-15T09:00",
      durationMinutes: 60,
      room: "Salle A201",
      jury: [
        { userId: manager.id, role: "president" },
        { userId: supervisor1.id, role: "supervisor" },
        { userId: teacher1.id, role: "examiner" },
      ],
    });
    if (!scheduled.ok) throw new Error(scheduled.error);

    void subject3Id;
  });

  afterEach(() => closeDb());

  it("students see only their own team, PFE progress, applications and defense", async () => {
    const aliceDash = await getStudentDashboard(db, alice);
    expect(aliceDash.role).toBe("student");
    expect(aliceDash.team?.name).toBe("Binôme Alpha");
    expect(aliceDash.pendingInvitationCount).toBe(0);
    expect(aliceDash.assignment?.subjectTitle).toBe("Sujet encadrant 1");
    expect(aliceDash.assignment?.supervisorName).toBe(supervisor1.name);
    expect(aliceDash.project?.id).toBe(project1Id);
    expect(aliceDash.project?.progressPercent).toBe(100);
    expect(aliceDash.project?.completedMilestoneCount).toBe(1);
    expect(aliceDash.applications.map((item) => item.subjectTitle)).toEqual([
      "Sujet encadrant 1",
    ]);
    expect(aliceDash.graduation?.id).toBe(graduationId);
    expect(aliceDash.graduation?.status).toBe("scheduled");
    expect(aliceDash.graduation?.room).toBe("Salle A201");
    expect(aliceDash.graduation?.juryCount).toBe(3);

    const carolDash = await getStudentDashboard(db, carol);
    expect(carolDash.team?.name).toBe("Binôme Beta");
    expect(carolDash.assignment?.subjectTitle).toBe("Sujet enseignant 1");
    expect(carolDash.project?.id).toBe(project2Id);
    expect(carolDash.project?.id).not.toBe(project1Id);
    expect(
      carolDash.applications.every(
        (application) => application.teamName === "Binôme Beta",
      ),
    ).toBe(true);
    expect(carolDash.graduation?.status).toBe("draft");

    const outsiderDash = await getStudentDashboard(db, outsider);
    expect(outsiderDash.team).toBeNull();
    expect(outsiderDash.assignment).toBeNull();
    expect(outsiderDash.project).toBeNull();
    expect(outsiderDash.applications).toEqual([]);
    expect(outsiderDash.graduation).toBeNull();
  });

  it("teachers see only their own subjects, applications to them and their jury defenses", async () => {
    const t1 = await getTeacherDashboard(db, teacher1);
    expect(t1.role).toBe("teacher");
    expect(t1.subjects.map((item) => item.title).sort()).toEqual(
      ["Sujet enseignant 1", "Sujet enseignant en attente"].sort(),
    );
    expect(t1.subjectStats).toEqual({
      total: 2,
      pending: 1,
      accepted: 1,
      rejected: 0,
      published: 1,
    });
    expect(t1.subjects.some((item) => item.title === "Sujet encadrant 1")).toBe(
      false,
    );
    expect(t1.applications).toHaveLength(1);
    expect(t1.applications[0]?.subjectTitle).toBe("Sujet enseignant 1");
    expect(t1.defenses.map((item) => item.id)).toEqual([graduationId]);
    expect(t1.defenseStats.scheduled).toBe(1);

    const t2 = await getTeacherDashboard(db, teacher2);
    expect(t2.subjects.map((item) => item.title).sort()).toEqual(
      ["Sujet enseignant 2", "Sujet en attente"].sort(),
    );
    expect(t2.applications).toEqual([]);
    expect(t2.defenses).toEqual([]);
    expect(t2.defenseStats.total).toBe(0);
  });

  it("supervisors see only supervised projects and their related defenses", async () => {
    const s1 = await getSupervisorDashboard(db, supervisor1);
    expect(s1.role).toBe("supervisor");
    expect(s1.subjects.map((item) => item.title)).toEqual([
      "Sujet encadrant 1",
    ]);
    expect(s1.applications.map((item) => item.subjectTitle)).toEqual([
      "Sujet encadrant 1",
    ]);
    expect(s1.projects.map((item) => item.id)).toEqual([project1Id]);
    expect(s1.projectStats).toMatchObject({
      total: 1,
      completed: 1,
      overdueMilestones: 0,
      averageProgressPercent: 100,
    });
    expect(s1.defenses.map((item) => item.id)).toEqual([graduationId]);
    expect(s1.defenseStats.scheduled).toBe(1);

    const s2 = await getSupervisorDashboard(db, supervisor2);
    expect(s2.subjects).toEqual([]);
    expect(s2.projects.map((item) => item.id)).toEqual([project2Id]);
    expect(s2.projects.some((item) => item.id === project1Id)).toBe(false);
    expect(s2.defenses).toHaveLength(1);
    expect(s2.defenses[0]?.id).not.toBe(graduationId);
    expect(s2.defenses[0]?.status).toBe("draft");
    expect(s2.defenseStats.draft).toBe(1);
  });

  it("managers see all assignments, defenses and pending subject proposals", async () => {
    const m = await getManagerDashboard(db, manager);
    expect(m.role).toBe("responsable");
    expect(m.assignments).toHaveLength(2);
    expect(m.assignments.map((item) => item.subjectTitle).sort()).toEqual(
      ["Sujet encadrant 1", "Sujet enseignant 1"].sort(),
    );
    expect(m.assignmentStats).toEqual({
      total: 2,
      awaitingSupervisor: 0,
      active: 2,
    });

    expect(m.defenses).toHaveLength(2);
    expect(m.defenseStats).toMatchObject({
      total: 2,
      scheduled: 1,
      draft: 1,
      published: 0,
    });
    const scheduled = m.defenses.find((item) => item.id === graduationId);
    expect(scheduled?.room).toBe("Salle A201");
    expect(scheduled?.juryCount).toBe(3);

    expect(m.pendingSubjects.map((item) => item.title).sort()).toEqual(
      ["Sujet en attente", "Sujet enseignant en attente"].sort(),
    );
    expect(
      m.pendingSubjects.some((item) => item.title === "Sujet encadrant 1"),
    ).toBe(false);
  });

  it("rejects unauthenticated or out-of-permission dashboard access", async () => {
    await expect(getStudentDashboard(db, null)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(getTeacherDashboard(db, alice)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(getStudentDashboard(db, teacher1)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(getSupervisorDashboard(db, teacher1)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(getSupervisorDashboard(db, manager)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(getManagerDashboard(db, supervisor1)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(getManagerDashboard(db, teacher1)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});
