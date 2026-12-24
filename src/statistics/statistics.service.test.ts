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
  assignSupervisor,
  listAssignments,
} from "~/assignments/assignments.service.server";
import {
  reviewApplication,
  submitApplication,
} from "~/applications/applications.service.server";
import {
  publishGraduationResults,
  scheduleGraduation,
  submitEvaluation,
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
import { EMPTY_STATISTICS_FILTERS } from "./statistics.constants";
import { exportAuthorizedData, getStatistics } from "./statistics.service.server";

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
  description: "Description du sujet de test pour les statistiques.",
  keywords: "statistiques, test",
  supervisionInfo: "Réunions hebdomadaires.",
  availablePlaces: 2,
};

const FILE_BYTES = new TextEncoder().encode("%PDF-1.4 statistics test");

describe("Module 6 — statistics and authorized exports", () => {
  let db: DB;
  let closeDb: () => void;
  let storage: DocumentStorage;
  let alice: PublicUser;
  let bob: PublicUser;
  let carol: PublicUser;
  let dave: PublicUser;
  let erin: PublicUser;
  let frank: PublicUser;
  let teacher1: PublicUser;
  let supervisor1: PublicUser;
  let supervisor2: PublicUser;
  let manager: PublicUser;
  let subject1Id: string;
  let subject2Id: string;
  let project1Id: string;
  let project2Id: string;
  let graduation1Id: string;
  let graduation2Id: string;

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

  async function makePublishedSubject(
    owner: PublicUser,
    input: { title: string; domain: string; specialization: string },
  ): Promise<string> {
    const created = await createSubject(db, owner, {
      ...SUBJECT_INPUT,
      ...input,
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

  async function makeTeam(
    leader: PublicUser,
    partner: PublicUser,
    name: string,
  ) {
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
    erin = await makeUser("student", "erin", "Erin Étudiante");
    frank = await makeUser("student", "frank", "Frank Étudiant");
    teacher1 = await makeUser("teacher", "teacher1", "Karim Enseignant");
    supervisor1 = await makeUser("supervisor", "supervisor1", "Sara Encadrante");
    supervisor2 = await makeUser("supervisor", "supervisor2", "Omar Encadrant");
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");

    subject1Id = await makePublishedSubject(supervisor1, {
      title: "Sujet IA",
      domain: "Informatique",
      specialization: "Intelligence artificielle",
    });
    subject2Id = await makePublishedSubject(teacher1, {
      title: "Sujet Sécurité",
      domain: "Réseaux",
      specialization: "Sécurité",
    });
    const pending = await createSubject(db, teacher1, {
      ...SUBJECT_INPUT,
      title: "Sujet Compilation",
      domain: "Informatique",
      specialization: "Compilation",
      supervisorName: teacher1.name,
      availablePlaces: 1,
    });
    if (!pending.ok) throw new Error(pending.error);

    await makeTeam(alice, bob, "Binôme Alpha");
    await makeTeam(carol, dave, "Binôme Beta");
    // Incomplete team with one pending invitation for team statistics.
    const incomplete = await createTeam(db, erin, { name: "Binôme Gamma" });
    if (!incomplete.ok) throw new Error(incomplete.error);
    const pendingInvite = await inviteStudent(db, erin, {
      teamId: incomplete.team.id,
      inviteeId: frank.id,
    });
    if (!pendingInvite.ok) throw new Error(pendingInvite.error);

    await applyAndAccept(alice, subject1Id);
    await applyAndAccept(carol, subject2Id);

    const assignments = await listAssignments(db, manager);
    project1Id = assignments.find(
      (assignment) => assignment.subjectTitle === "Sujet IA",
    )!.id;
    project2Id = assignments.find(
      (assignment) => assignment.subjectTitle === "Sujet Sécurité",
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

    // Project 1: completed milestone => progress 100%, state completed.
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

    // Project 1: submit, verify, schedule and publish a defense result.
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
    graduation1Id = dossier.data.summary.id;
    const verified = await verifyDossier(db, manager, {
      graduationId: graduation1Id,
      decision: "verified",
      comment: "",
    });
    if (!verified.ok) throw new Error(verified.error);
    const scheduled = await scheduleGraduation(db, manager, {
      graduationId: graduation1Id,
      scheduledAt: "2027-06-15T09:00",
      durationMinutes: 60,
      room: "Salle A201",
      jury: [
        { userId: teacher1.id, role: "president" },
        { userId: supervisor1.id, role: "supervisor" },
        { userId: supervisor2.id, role: "examiner" },
      ],
    });
    if (!scheduled.ok) throw new Error(scheduled.error);

    const scores: [PublicUser, number][] = [
      [teacher1, 15],
      [supervisor1, 12],
      [supervisor2, 18],
    ];
    for (const [actor, score] of scores) {
      const evaluated = await submitEvaluation(db, actor, {
        graduationId: graduation1Id,
        score,
        appreciation: "Évaluation conforme.",
      });
      if (!evaluated.ok) throw new Error(evaluated.error);
    }
    const published = await publishGraduationResults(db, manager, {
      graduationId: graduation1Id,
      deliberation: "Résultat admis à l'unanimité.",
    });
    if (!published.ok) throw new Error(published.error);

    // Listing defenses creates the draft row for project 2 and lets us
    // capture its id for assertions.
    const { listGraduations } = await import(
      "~/graduations/graduations.service.server"
    );
    const defenses = await listGraduations(db, manager);
    graduation2Id = defenses.find(
      (defense) => defense.projectId === project2Id,
    )!.id;
    void graduation2Id;
  });

  afterEach(() => closeDb());

  it("manager sees global subject, team, assignment, PFE and defense statistics", async () => {
    const stats = await getStatistics(
      db,
      manager,
      EMPTY_STATISTICS_FILTERS,
    );
    expect(stats.scope).toBe("all");
    expect(stats.subjectStats).toMatchObject({
      total: 3,
      pending: 1,
      accepted: 2,
      rejected: 0,
      published: 2,
      totalPlaces: 3,
    });
    expect(stats.subjectStats.byDomain).toEqual([
      { label: "Informatique", count: 2 },
      { label: "Réseaux", count: 1 },
    ]);

    expect(stats.teamStats).toEqual({
      total: 3,
      complete: 2,
      incomplete: 1,
      studentCount: 5,
      pendingInvitations: 1,
      assigned: 2,
      unassigned: 1,
    });
    expect(stats.assignmentStats).toMatchObject({
      total: 2,
      awaitingSupervisor: 0,
      active: 2,
    });
    expect(stats.assignmentStats.supervisorWorkload).toEqual(
      expect.arrayContaining([
        {
          supervisorId: supervisor1.id,
          supervisorName: supervisor1.name,
          count: 1,
          activeCount: 1,
        },
        {
          supervisorId: supervisor2.id,
          supervisorName: supervisor2.name,
          count: 1,
          activeCount: 1,
        },
      ]),
    );
    expect(stats.assignmentStats.supervisorWorkload).toHaveLength(2);

    expect(stats.projectStats).toMatchObject({
      total: 2,
      completed: 1,
      notStarted: 1,
      averageProgressPercent: 50,
    });
    expect(stats.projects).toHaveLength(2);
    expect(stats.defenseStats).toMatchObject({
      total: 2,
      published: 1,
      draft: 1,
    });
    expect(stats.defenses).toHaveLength(2);
    expect(stats.filterOptions.domains).toEqual(["Informatique", "Réseaux"]);
    expect(stats.filterOptions.supervisors.map((item) => item.id).sort()).toEqual(
      [supervisor1.id, supervisor2.id].sort(),
    );
  });

  it("filters statistics by domain, specialization, supervisor and state", async () => {
    const byDomain = await getStatistics(db, manager, {
      ...EMPTY_STATISTICS_FILTERS,
      domain: "Réseaux",
    });
    expect(byDomain.subjectStats.total).toBe(1);
    expect(byDomain.assignmentStats.total).toBe(1);
    expect(byDomain.projects.map((project) => project.id)).toEqual([project2Id]);
    expect(byDomain.defenses.map((defense) => defense.projectId)).toEqual([
      project2Id,
    ]);
    expect(byDomain.teamStats.total).toBe(1);

    const bySpecialization = await getStatistics(db, manager, {
      ...EMPTY_STATISTICS_FILTERS,
      specialization: "Intelligence artificielle",
    });
    expect(bySpecialization.projects.map((project) => project.id)).toEqual([
      project1Id,
    ]);

    const bySupervisor = await getStatistics(db, manager, {
      ...EMPTY_STATISTICS_FILTERS,
      supervisorId: supervisor2.id,
    });
    expect(bySupervisor.assignmentStats.total).toBe(1);
    expect(bySupervisor.projects.map((project) => project.id)).toEqual([
      project2Id,
    ]);
    expect(bySupervisor.defenses.map((defense) => defense.projectId)).toEqual([
      project2Id,
    ]);

    const byState = await getStatistics(db, manager, {
      ...EMPTY_STATISTICS_FILTERS,
      state: "completed",
    });
    expect(byState.projects.map((project) => project.id)).toEqual([project1Id]);
    expect(byState.defenses.map((defense) => defense.projectId)).toEqual([
      project1Id,
    ]);
  });

  it("scopes supervisor statistics to their own subjects and supervised PFE", async () => {
    const s1 = await getStatistics(
      db,
      supervisor1,
      EMPTY_STATISTICS_FILTERS,
    );
    expect(s1.scope).toBe("supervised");
    expect(s1.subjects.map((item) => item.title)).toEqual(["Sujet IA"]);
    expect(s1.projects.map((project) => project.id)).toEqual([project1Id]);
    expect(s1.assignmentStats.total).toBe(1);
    expect(s1.teamStats).toMatchObject({
      total: 1,
      complete: 1,
      studentCount: 2,
      assigned: 1,
      unassigned: 0,
    });
    expect(s1.defenses.map((defense) => defense.projectId)).toEqual([
      project1Id,
    ]);
    expect(s1.assignments).toEqual([]);

    // supervisor2 supervises project 2 and is also examiner on project 1.
    const s2 = await getStatistics(
      db,
      supervisor2,
      EMPTY_STATISTICS_FILTERS,
    );
    expect(s2.subjects).toEqual([]);
    expect(s2.projects.map((project) => project.id)).toEqual([project2Id]);
    expect(s2.defenses.map((defense) => defense.projectId).sort()).toEqual(
      [project1Id, project2Id].sort(),
    );
  });

  it("rejects statistics for unauthenticated and unauthorized roles", async () => {
    await expect(
      getStatistics(db, null, EMPTY_STATISTICS_FILTERS),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      getStatistics(db, alice, EMPTY_STATISTICS_FILTERS),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      getStatistics(db, teacher1, EMPTY_STATISTICS_FILTERS),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("manager exports authorized datasets as CSV and JSON", async () => {
    const csvSubjects = await exportAuthorizedData(db, manager, {
      dataset: "subjects",
      format: "csv",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(csvSubjects.rowCount).toBe(3);
    expect(csvSubjects.content.startsWith("\uFEFF")).toBe(true);
    expect(csvSubjects.content).toContain("Titre");
    expect(csvSubjects.content).toContain("Sujet IA");
    expect(csvSubjects.fileName).toMatch(/^pfe-subjects-\d{4}-\d{2}-\d{2}\.csv$/);

    const jsonSubjects = await exportAuthorizedData(db, manager, {
      dataset: "subjects",
      format: "json",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(JSON.parse(jsonSubjects.content)).toHaveLength(3);

    const teams = await exportAuthorizedData(db, manager, {
      dataset: "teams",
      format: "csv",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(teams.rowCount).toBe(3);
    expect(teams.content).toContain("Binôme Gamma");
    expect(teams.content).toContain("Binôme Alpha");
    expect(teams.content).toContain(alice.email);

    const assignments = await exportAuthorizedData(db, manager, {
      dataset: "assignments",
      format: "csv",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(assignments.rowCount).toBe(2);
    expect(assignments.content).toContain("Sujet Sécurité");

    const projects = await exportAuthorizedData(db, manager, {
      dataset: "projects",
      format: "csv",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(projects.rowCount).toBe(2);
    expect(projects.content).toContain("Sujet IA");
    expect(projects.content).toContain("Terminé");

    const defenses = await exportAuthorizedData(db, manager, {
      dataset: "defenses",
      format: "csv",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(defenses.rowCount).toBe(2);
    expect(defenses.content).toContain("Sujet IA");
    expect(defenses.content).toContain("Sujet Sécurité");
  });

  it("results export contains only published results and respects filters", async () => {
    const results = await exportAuthorizedData(db, manager, {
      dataset: "results",
      format: "json",
      filters: EMPTY_STATISTICS_FILTERS,
    });
    expect(results.rowCount).toBe(1);
    const parsed = JSON.parse(results.content) as Array<Record<string, unknown>>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      subjectTitle: "Sujet IA",
      averageScore: 15,
      result: "Admis",
    });
    expect(results.content).not.toContain("Sujet Sécurité");

    const filtered = await exportAuthorizedData(db, manager, {
      dataset: "results",
      format: "csv",
      filters: { ...EMPTY_STATISTICS_FILTERS, domain: "Réseaux" },
    });
    expect(filtered.rowCount).toBe(0);

    const filteredProjects = await exportAuthorizedData(db, manager, {
      dataset: "projects",
      format: "json",
      filters: { ...EMPTY_STATISTICS_FILTERS, state: "completed" },
    });
    expect(filteredProjects.rowCount).toBe(1);
  });

  it("rejects exports without exports:generate permission", async () => {
    const input = {
      dataset: "subjects" as const,
      format: "csv" as const,
      filters: EMPTY_STATISTICS_FILTERS,
    };
    await expect(
      exportAuthorizedData(db, null, input),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      exportAuthorizedData(db, alice, input),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      exportAuthorizedData(db, teacher1, input),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      exportAuthorizedData(db, supervisor1, input),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
