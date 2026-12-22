import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { applications, assignments, relations, subjects, users } from "~/db/schema";
import {
  createSubject,
  listPublishedSubjects,
  setSubjectPublished,
  validateSubject,
} from "~/subjects/subjects.service.server";
import { EMPTY_CATALOG_FILTERS } from "~/subjects/subject.constants";
import { createTeam, inviteStudent, respondToInvitation } from "~/teams/teams.service.server";
import {
  listApplicationsForReview,
  listOwnApplications,
  reviewApplication,
  submitApplication,
} from "./applications.service.server";

/**
 * Module 3 — integration tests for candidatures.
 *
 * Exercises Module 3 against Module 2 (subjects created/validated/published
 * through the real Module 2 service) and Module 1 (users/roles), on an
 * in-memory SQLite database built from the real migrations.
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
  availablePlaces: 1,
};

describe("Module 3 — applications service", () => {
  let db: DB;
  let closeDb: () => void;
  let alice: PublicUser;
  let bob: PublicUser;
  let carol: PublicUser;
  let dave: PublicUser;
  let teacher: PublicUser;
  let teacher2: PublicUser;
  let manager: PublicUser;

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

  async function makeCompleteTeam(
    leader: PublicUser,
    partner: PublicUser,
    name: string,
  ) {
    const team = await createTeam(db, leader, { name });
    if (!team.ok) throw new Error(team.error);
    const inv = await inviteStudent(db, leader, {
      teamId: team.team.id,
      inviteeId: partner.id,
    });
    if (!inv.ok) throw new Error(inv.error);
    const accepted = await respondToInvitation(db, partner, {
      invitationId: inv.invitation.id,
      decision: "accepted",
    });
    if (!accepted.ok) throw new Error(accepted.error);
    return team.team;
  }

  async function makePublishedSubject(
    owner: PublicUser,
    overrides: Partial<typeof SUBJECT_INPUT> = {},
  ) {
    const created = await createSubject(db, owner, {
      ...SUBJECT_INPUT,
      ...overrides,
    });
    if (!created.ok) throw new Error(created.error);
    const accepted = await validateSubject(db, manager, {
      id: created.subject.id,
      decision: "accepted",
      comment: "",
    });
    if (!accepted.ok) throw new Error(accepted.error);
    const published = await setSubjectPublished(db, manager, {
      id: created.subject.id,
      published: true,
    });
    if (!published.ok) throw new Error(published.error);
    return published.subject;
  }

  beforeEach(async () => {
    const ctx = createTestDb();
    db = ctx.db;
    closeDb = ctx.close;
    alice = await makeUser("student", "alice", "Alice Étudiante");
    bob = await makeUser("student", "bob", "Bob Étudiant");
    carol = await makeUser("student", "carol", "Carol Étudiante");
    dave = await makeUser("student", "dave", "Dave Étudiant");
    teacher = await makeUser("teacher", "teacher1", "Karim Enseignant");
    teacher2 = await makeUser("teacher", "teacher2", "Nadia Enseignante");
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");
  });

  afterEach(() => closeDb());

  describe("US9 — submit an application", () => {
    it("lets a complete team apply to a published subject", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher);
      const res = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "  Nous sommes très motivés.  ",
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.application.status).toBe("pending");
      expect(res.application.teamName).toBe("Binôme 1");
      expect(res.application.teamMembers).toHaveLength(2);
      expect(res.application.subjectTitle).toBe(subject.title);
      expect(res.application.submittedByName).toBe("Alice Étudiante");
      expect(res.application.message).toBe("Nous sommes très motivés.");
    });

    it("refuses a student without a team", async () => {
      const subject = await makePublishedSubject(teacher);
      const res = await submitApplication(db, dave, { subjectId: subject.id, message: "" });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("équipe");
    });

    it("refuses an incomplete team (1 member)", async () => {
      const team = await createTeam(db, alice, { name: "Solo" });
      if (!team.ok) throw new Error(team.error);
      const subject = await makePublishedSubject(teacher);
      const res = await submitApplication(db, alice, { subjectId: subject.id, message: "" });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("complète");
    });

    it("refuses a duplicate application to the same subject", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher);
      const first = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      expect(first.ok).toBe(true);
      const dup = await submitApplication(db, bob, {
        subjectId: subject.id,
        message: "",
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.error).toContain("déjà candidaté");
    });

    it("refuses an unpublished or rejected subject", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const created = await createSubject(db, teacher, SUBJECT_INPUT);
      if (!created.ok) throw new Error(created.error);
      const res = await submitApplication(db, alice, {
        subjectId: created.subject.id,
        message: "",
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("publié");
    });

    it("refuses an unknown subject", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const res = await submitApplication(db, alice, {
        subjectId: "does-not-exist",
        message: "",
      });
      expect(res.ok).toBe(false);
    });

    it("refuses non-students and unauthenticated callers", async () => {
      const subject = await makePublishedSubject(teacher);
      await expect(
        submitApplication(db, teacher, { subjectId: subject.id, message: "" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        submitApplication(db, null, { subjectId: subject.id, message: "" }),
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });
  });

  describe("US10 — track own applications", () => {
    it("lists the team's applications and nothing for a student without a team", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher);
      await submitApplication(db, alice, { subjectId: subject.id, message: "" });

      const aliceApps = await listOwnApplications(db, alice);
      expect(aliceApps).toHaveLength(1);
      const bobApps = await listOwnApplications(db, bob);
      expect(bobApps).toHaveLength(1);
      const daveApps = await listOwnApplications(db, dave);
      expect(daveApps).toEqual([]);
    });
  });

  describe("US11 — review applications", () => {
    it("shows every application to the manager and only own-subject applications to a teacher", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      await makeCompleteTeam(carol, dave, "Binôme 2");
      const subject1 = await makePublishedSubject(teacher);
      const subject2 = await makePublishedSubject(teacher2);
      await submitApplication(db, alice, { subjectId: subject1.id, message: "" });
      await submitApplication(db, carol, { subjectId: subject2.id, message: "" });

      const managerApps = await listApplicationsForReview(db, manager);
      expect(managerApps).toHaveLength(2);

      const teacherApps = await listApplicationsForReview(db, teacher);
      expect(teacherApps).toHaveLength(1);
      expect(teacherApps[0]?.subjectId).toBe(subject1.id);

      await expect(
        listApplicationsForReview(db, alice),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("accepting an application allocates the subject and creates an assignment", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher, { availablePlaces: 1 });
      const submitted = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      if (!submitted.ok) throw new Error(submitted.error);

      const reviewed = await reviewApplication(db, manager, {
        applicationId: submitted.application.id,
        decision: "accepted",
        comment: "Bon profil.",
      });
      expect(reviewed.ok).toBe(true);
      if (!reviewed.ok) return;
      expect(reviewed.application.status).toBe("accepted");
      expect(reviewed.application.decisionByName).toBe("Mohamed Responsable");
      expect(reviewed.application.decisionComment).toBe("Bon profil.");

      const [assignment] = await db.select().from(assignments);
      expect(assignment?.subjectId).toBe(subject.id);
      expect(assignment?.teamId).toBe(submitted.application.teamId);
      expect(assignment?.supervisorId).toBeNull();

      const [updatedSubject] = await db
        .select()
        .from(subjects)
        .where(eq(subjects.id, subject.id));
      expect(updatedSubject?.availablePlaces).toBe(0);

      // Module 2 catalogue integration: a fully allocated subject disappears.
      const catalog = await listPublishedSubjects(
        db,
        alice,
        EMPTY_CATALOG_FILTERS,
      );
      expect(catalog.subjects.some((s) => s.id === subject.id)).toBe(false);
    });

    it("rejecting an application leaves the subject available", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher, { availablePlaces: 1 });
      const submitted = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      if (!submitted.ok) throw new Error(submitted.error);
      const reviewed = await reviewApplication(db, manager, {
        applicationId: submitted.application.id,
        decision: "rejected",
        comment: "Pas cette année.",
      });
      expect(reviewed.ok).toBe(true);
      if (!reviewed.ok) return;
      expect(reviewed.application.status).toBe("rejected");
      expect(await db.select().from(assignments)).toHaveLength(0);
      const [updatedSubject] = await db
        .select()
        .from(subjects)
        .where(eq(subjects.id, subject.id));
      expect(updatedSubject?.availablePlaces).toBe(1);
    });

    it("refuses reviewing an already-processed application", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher);
      const submitted = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      if (!submitted.ok) throw new Error(submitted.error);
      await reviewApplication(db, manager, {
        applicationId: submitted.application.id,
        decision: "rejected",
        comment: "",
      });
      const again = await reviewApplication(db, manager, {
        applicationId: submitted.application.id,
        decision: "accepted",
        comment: "",
      });
      expect(again.ok).toBe(false);
      if (!again.ok) expect(again.error).toContain("déjà été traitée");
    });

    it("lets the owner teacher accept an application to their own subject", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher);
      const submitted = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      if (!submitted.ok) throw new Error(submitted.error);
      const reviewed = await reviewApplication(db, teacher, {
        applicationId: submitted.application.id,
        decision: "accepted",
        comment: "",
      });
      expect(reviewed.ok).toBe(true);
    });

    it("forbids a teacher from reviewing an application to another teacher's subject", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher2);
      const submitted = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      if (!submitted.ok) throw new Error(submitted.error);
      await expect(
        reviewApplication(db, teacher, {
          applicationId: submitted.application.id,
          decision: "accepted",
          comment: "",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("forbids students from reviewing applications", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject = await makePublishedSubject(teacher);
      const submitted = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      if (!submitted.ok) throw new Error(submitted.error);
      await expect(
        reviewApplication(db, alice, {
          applicationId: submitted.application.id,
          decision: "accepted",
          comment: "",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("refuses accepting when the subject has no place left (conflict)", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      await makeCompleteTeam(carol, dave, "Binôme 2");
      const subject = await makePublishedSubject(teacher, { availablePlaces: 1 });
      const app1 = await submitApplication(db, alice, {
        subjectId: subject.id,
        message: "",
      });
      const app2 = await submitApplication(db, carol, {
        subjectId: subject.id,
        message: "",
      });
      if (!app1.ok || !app2.ok) throw new Error("apply failed");

      const first = await reviewApplication(db, manager, {
        applicationId: app1.application.id,
        decision: "accepted",
        comment: "",
      });
      expect(first.ok).toBe(true);

      const conflict = await reviewApplication(db, manager, {
        applicationId: app2.application.id,
        decision: "accepted",
        comment: "",
      });
      expect(conflict.ok).toBe(false);
      if (!conflict.ok) expect(conflict.error).toContain("Conflit");
    });

    it("automatically rejects the team's other pending applications on acceptance", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject1 = await makePublishedSubject(teacher);
      const subject2 = await makePublishedSubject(teacher2);
      const app1 = await submitApplication(db, alice, {
        subjectId: subject1.id,
        message: "",
      });
      const app2 = await submitApplication(db, alice, {
        subjectId: subject2.id,
        message: "",
      });
      if (!app1.ok || !app2.ok) throw new Error("apply failed");

      await reviewApplication(db, manager, {
        applicationId: app1.application.id,
        decision: "accepted",
        comment: "",
      });

      const [other] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, app2.application.id));
      expect(other?.status).toBe("rejected");

      // The team can no longer apply to another subject.
      const subject3 = await makePublishedSubject(teacher);
      const blocked = await submitApplication(db, alice, {
        subjectId: subject3.id,
        message: "",
      });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) expect(blocked.error).toContain("déjà un sujet affecté");
    });

    it("refuses accepting a second application for a team that already has an assignment", async () => {
      await makeCompleteTeam(alice, bob, "Binôme 1");
      const subject1 = await makePublishedSubject(teacher);
      const subject2 = await makePublishedSubject(teacher2);
      const app1 = await submitApplication(db, alice, {
        subjectId: subject1.id,
        message: "",
      });
      const app2 = await submitApplication(db, alice, {
        subjectId: subject2.id,
        message: "",
      });
      if (!app1.ok || !app2.ok) throw new Error("apply failed");

      await reviewApplication(db, manager, {
        applicationId: app1.application.id,
        decision: "accepted",
        comment: "",
      });
      // app2 was auto-rejected, so reviewing it is refused as already processed.
      const res = await reviewApplication(db, manager, {
        applicationId: app2.application.id,
        decision: "accepted",
        comment: "",
      });
      expect(res.ok).toBe(false);
    });
  });
});
