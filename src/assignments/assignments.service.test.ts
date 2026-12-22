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
  getOwnAssignment,
  listAssignments,
  listSupervisorCandidates,
  removeSupervisor,
} from "./assignments.service.server";

/**
 * Module 3 — integration tests for affectations.
 *
 * Builds the full chain with the real services of Modules 2 and 3
 * (subject → team → application → assignment) on an in-memory SQLite
 * database created from the real migrations.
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

describe("Module 3 — assignments service", () => {
  let db: DB;
  let closeDb: () => void;
  let alice: PublicUser;
  let bob: PublicUser;
  let teacher: PublicUser;
  let supervisor: PublicUser;
  let inactiveSupervisor: PublicUser;
  let manager: PublicUser;
  let assignmentId: string;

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

  beforeEach(async () => {
    const ctx = createTestDb();
    db = ctx.db;
    closeDb = ctx.close;
    alice = await makeUser("student", "alice", "Alice Étudiante");
    bob = await makeUser("student", "bob", "Bob Étudiant");
    teacher = await makeUser("teacher", "teacher1", "Karim Enseignant");
    supervisor = await makeUser("supervisor", "supervisor1", "Sara Encadrante");
    inactiveSupervisor = await makeUser(
      "supervisor",
      "supervisor2",
      "Inactif Encadrant",
      false,
    );
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");

    // Full chain: subject → team → application → accepted → assignment.
    const subject = await createSubject(db, teacher, SUBJECT_INPUT);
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

    const list = await listAssignments(db, manager);
    assignmentId = list[0]!.id;
  });

  afterEach(() => closeDb());

  describe("US12 — list assignments", () => {
    it("lists assignments with team, members, subject and awaiting status", async () => {
      const list = await listAssignments(db, manager);
      expect(list).toHaveLength(1);
      const assignment = list[0]!;
      expect(assignment.teamName).toBe("Binôme 1");
      expect(assignment.members).toHaveLength(2);
      expect(assignment.subjectTitle).toBe(SUBJECT_INPUT.title);
      expect(assignment.supervisorId).toBeNull();
      expect(assignment.status).toBe("awaiting_supervisor");
      expect(assignment.assignedByName).toBe("Mohamed Responsable");
    });

    it("forbids non-managers from listing assignments", async () => {
      await expect(listAssignments(db, teacher)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(listAssignments(db, alice)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(listAssignments(db, null)).rejects.toBeInstanceOf(
        UnauthorizedError,
      );
    });

    it("gives a student their own team's assignment only", async () => {
      const own = await getOwnAssignment(db, alice);
      expect(own?.id).toBe(assignmentId);
      const other = await makeUser("student", "carol", "Carol Étudiante");
      expect(await getOwnAssignment(db, other)).toBeNull();
    });
  });

  describe("US12 — supervisor candidates", () => {
    it("lists only active teacher/supervisor accounts", async () => {
      const candidates = await listSupervisorCandidates(db, manager);
      const ids = candidates.map((c) => c.id).sort();
      expect(ids).toEqual(["supervisor1", "teacher1"]);
      expect(ids).not.toContain(inactiveSupervisor.id);
      expect(ids).not.toContain("alice");
    });

    it("forbids non-managers from listing candidates", async () => {
      await expect(
        listSupervisorCandidates(db, teacher),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("US12 — assign a supervisor", () => {
    it("assigns a supervisor and switches the status to active", async () => {
      const res = await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: supervisor.id,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.assignment.supervisorId).toBe(supervisor.id);
      expect(res.assignment.supervisorName).toBe("Sara Encadrante");
      expect(res.assignment.status).toBe("active");
      expect(res.assignment.supervisorAssignedAt).not.toBeNull();
    });

    it("refuses a second supervisor while one is already assigned (conflict)", async () => {
      await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: supervisor.id,
      });
      const conflict = await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: teacher.id,
      });
      expect(conflict.ok).toBe(false);
      if (!conflict.ok) expect(conflict.error).toContain("Conflit");
    });

    it("refuses a non-eligible role (student) and inactive accounts", async () => {
      const studentRes = await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: alice.id,
      });
      expect(studentRes.ok).toBe(false);
      if (!studentRes.ok) expect(studentRes.error).toContain("enseignant");
      const inactiveRes = await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: inactiveSupervisor.id,
      });
      expect(inactiveRes.ok).toBe(false);
      if (!inactiveRes.ok) expect(inactiveRes.error).toContain("désactivé");
    });

    it("refuses an unknown assignment or supervisor", async () => {
      const noAssignment = await assignSupervisor(db, manager, {
        assignmentId: "nope",
        supervisorId: supervisor.id,
      });
      expect(noAssignment.ok).toBe(false);
      const noSupervisor = await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: "nope",
      });
      expect(noSupervisor.ok).toBe(false);
    });

    it("forbids non-managers from assigning a supervisor", async () => {
      await expect(
        assignSupervisor(db, teacher, {
          assignmentId,
          supervisorId: supervisor.id,
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        assignSupervisor(db, alice, {
          assignmentId,
          supervisorId: supervisor.id,
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("US12 — remove a supervisor", () => {
    it("removes the supervisor and returns to awaiting_supervisor", async () => {
      await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: supervisor.id,
      });
      const removed = await removeSupervisor(db, manager, { assignmentId });
      expect(removed.ok).toBe(true);
      if (!removed.ok) return;
      expect(removed.assignment.supervisorId).toBeNull();
      expect(removed.assignment.status).toBe("awaiting_supervisor");

      // After removal another supervisor can be assigned (conflict resolved).
      const reassigned = await assignSupervisor(db, manager, {
        assignmentId,
        supervisorId: teacher.id,
      });
      expect(reassigned.ok).toBe(true);
    });

    it("refuses removing when no supervisor is assigned", async () => {
      const res = await removeSupervisor(db, manager, { assignmentId });
      expect(res.ok).toBe(false);
    });

    it("forbids non-managers from removing a supervisor", async () => {
      await expect(
        removeSupervisor(db, teacher, { assignmentId }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});
