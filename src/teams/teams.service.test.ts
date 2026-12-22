import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  applications,
  assignments,
  relations,
  teamInvitations,
  teamMembers,
  teams,
  users,
} from "~/db/schema";
import {
  createSubject,
  setSubjectPublished,
  validateSubject,
} from "~/subjects/subjects.service.server";
import {
  cancelInvitation,
  createTeam,
  deleteTeam,
  getTeamOverview,
  inviteStudent,
  listStudentCandidates,
  renameTeam,
  respondToInvitation,
} from "./teams.service.server";

/**
 * Module 3 — integration tests for team constitution.
 *
 * Runs against an in-memory SQLite database created from the real Drizzle
 * migrations, so the schema, unique indexes, foreign keys and queries are
 * exercised.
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

describe("Module 3 — teams service", () => {
  let db: DB;
  let closeDb: () => void;
  let alice: PublicUser;
  let bob: PublicUser;
  let carol: PublicUser;
  let dave: PublicUser;
  let teacher: PublicUser;
  let manager: PublicUser;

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
    carol = await makeUser("student", "carol", "Carol Étudiante");
    dave = await makeUser("student", "dave", "Dave Étudiant");
    teacher = await makeUser("teacher", "teacher1", "Karim Enseignant");
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");
  });

  afterEach(() => closeDb());

  describe("US7 — create a team", () => {
    it("creates a team with the student as leader and first member", async () => {
      const result = await createTeam(db, alice, { name: "  Les Innovateurs " });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.team.name).toBe("Les Innovateurs");
      expect(result.team.leaderId).toBe("alice");
      expect(result.team.leaderName).toBe("Alice Étudiante");
      expect(result.team.memberCount).toBe(1);
      expect(result.team.isComplete).toBe(false);
      expect(result.team.members[0]?.role).toBe("leader");
    });

    it("refuses a second team for the same student", async () => {
      const first = await createTeam(db, alice, { name: "Binôme A" });
      expect(first.ok).toBe(true);
      const second = await createTeam(db, alice, { name: "Binôme B" });
      expect(second.ok).toBe(false);
      if (!second.ok) expect(second.error).toContain("déjà");
    });

    it("refuses non-students and unauthenticated callers", async () => {
      await expect(createTeam(db, teacher, { name: "Binôme" })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(createTeam(db, manager, { name: "Binôme" })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(createTeam(db, null, { name: "Binôme" })).rejects.toBeInstanceOf(
        UnauthorizedError,
      );
    });
  });

  describe("US7/US8 — invitations", () => {
    async function createAliceTeam() {
      const res = await createTeam(db, alice, { name: "Binôme Alice" });
      if (!res.ok) throw new Error(res.error);
      return res.team;
    }

    it("lets a team member invite another student", async () => {
      const team = await createAliceTeam();
      const res = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.invitation.status).toBe("pending");
      expect(res.invitation.inviteeName).toBe("Bob Étudiant");
      expect(res.invitation.teamName).toBe("Binôme Alice");
    });

    it("refuses duplicate pending invitations", async () => {
      const team = await createAliceTeam();
      await inviteStudent(db, alice, { teamId: team.id, inviteeId: bob.id });
      const dup = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.error).toContain("déjà en attente");
    });

    it("refuses self-invitation, non-students and inactive students", async () => {
      const team = await createAliceTeam();
      const self = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: alice.id,
      });
      expect(self.ok).toBe(false);
      const nonStudent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: teacher.id,
      });
      expect(nonStudent.ok).toBe(false);
      const inactive = await makeUser("student", "inactive1", "Inactif", false);
      const res = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: inactive.id,
      });
      expect(res.ok).toBe(false);
    });

    it("refuses invitations from a non-member of the team", async () => {
      const team = await createAliceTeam();
      await expect(
        inviteStudent(db, bob, { teamId: team.id, inviteeId: carol.id }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("refuses inviting a student who already has a team", async () => {
      const team = await createAliceTeam();
      await createTeam(db, bob, { name: "Binôme Bob" });
      const res = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("déjà");
    });

    it("lets the invitee accept and completes the binôme", async () => {
      const team = await createAliceTeam();
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      const accepted = await respondToInvitation(db, bob, {
        invitationId: sent.invitation.id,
        decision: "accepted",
      });
      expect(accepted.ok).toBe(true);
      if (!accepted.ok) return;
      expect(accepted.invitation.status).toBe("accepted");

      const overview = await getTeamOverview(db, bob);
      expect(overview.team?.memberCount).toBe(2);
      expect(overview.team?.isComplete).toBe(true);
      expect(overview.team?.members.map((m) => m.userId).sort()).toEqual([
        "alice",
        "bob",
      ]);
    });

    it("lets the invitee reject an invitation", async () => {
      const team = await createAliceTeam();
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      const rejected = await respondToInvitation(db, bob, {
        invitationId: sent.invitation.id,
        decision: "rejected",
      });
      expect(rejected.ok).toBe(true);
      if (!rejected.ok) return;
      expect(rejected.invitation.status).toBe("rejected");
      const overview = await getTeamOverview(db, alice);
      expect(overview.team?.memberCount).toBe(1);
      // A rejected invitation is no longer pending, so it can be re-sent.
      const again = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      expect(again.ok).toBe(true);
    });

    it("refuses a response from anyone but the invitee", async () => {
      const team = await createAliceTeam();
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      await expect(
        respondToInvitation(db, carol, {
          invitationId: sent.invitation.id,
          decision: "accepted",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("refuses responding twice to the same invitation", async () => {
      const team = await createAliceTeam();
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      await respondToInvitation(db, bob, {
        invitationId: sent.invitation.id,
        decision: "rejected",
      });
      const second = await respondToInvitation(db, bob, {
        invitationId: sent.invitation.id,
        decision: "accepted",
      });
      expect(second.ok).toBe(false);
    });

    it("cancels the invitee's other pending invitations once they join a team", async () => {
      const teamA = await createAliceTeam();
      const teamB = await createTeam(db, carol, { name: "Binôme Carol" });
      if (!teamB.ok) throw new Error(teamB.error);
      const invA = await inviteStudent(db, alice, {
        teamId: teamA.id,
        inviteeId: bob.id,
      });
      const invB = await inviteStudent(db, carol, {
        teamId: teamB.team.id,
        inviteeId: bob.id,
      });
      if (!invA.ok || !invB.ok) throw new Error("invite failed");

      await respondToInvitation(db, bob, {
        invitationId: invA.invitation.id,
        decision: "accepted",
      });

      const overview = await getTeamOverview(db, bob);
      const other = overview.receivedInvitations.find(
        (inv) => inv.id === invB.invitation.id,
      );
      expect(other?.status).toBe("cancelled");
      // Bob cannot join a second team.
      const second = await respondToInvitation(db, bob, {
        invitationId: invB.invitation.id,
        decision: "accepted",
      });
      expect(second.ok).toBe(false);
    });

    it("prevents a third member: only one of two pending invitees can join", async () => {
      const team = await createAliceTeam();
      const invBob = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      const invCarol = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: carol.id,
      });
      if (!invBob.ok || !invCarol.ok) throw new Error("invite failed");

      const first = await respondToInvitation(db, bob, {
        invitationId: invBob.invitation.id,
        decision: "accepted",
      });
      expect(first.ok).toBe(true);
      const second = await respondToInvitation(db, carol, {
        invitationId: invCarol.invitation.id,
        decision: "accepted",
      });
      expect(second.ok).toBe(false);
      if (!second.ok) expect(second.error).toContain("complète");

      const rows = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.teamId, team.id));
      expect(rows).toHaveLength(2);
    });

    it("lets a team member cancel a pending invitation", async () => {
      const team = await createAliceTeam();
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      const cancelled = await cancelInvitation(db, alice, {
        invitationId: sent.invitation.id,
      });
      expect(cancelled.ok).toBe(true);
      if (!cancelled.ok) return;
      expect(cancelled.invitation.status).toBe("cancelled");

      const late = await respondToInvitation(db, bob, {
        invitationId: sent.invitation.id,
        decision: "accepted",
      });
      expect(late.ok).toBe(false);
    });

    it("refuses cancelling an invitation from outside the team", async () => {
      const team = await createAliceTeam();
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      await expect(
        cancelInvitation(db, carol, { invitationId: sent.invitation.id }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("lists student candidates excluding self, non-students and inactive accounts", async () => {
      const candidates = await listStudentCandidates(db, alice);
      const ids = candidates.map((c) => c.id).sort();
      expect(ids).toEqual(["bob", "carol", "dave"]);
      expect(candidates.every((c) => c.id !== alice.id)).toBe(true);
    });
  });

  describe("US8 — overview", () => {
    it("returns an empty overview for a student without a team", async () => {
      const overview = await getTeamOverview(db, dave);
      expect(overview.team).toBeNull();
      expect(overview.sentInvitations).toEqual([]);
      expect(overview.receivedInvitations).toEqual([]);
    });

    it("returns the team, sent invitations and received invitations", async () => {
      const team = await createTeam(db, alice, { name: "Binôme Alice" });
      if (!team.ok) throw new Error(team.error);
      await inviteStudent(db, alice, { teamId: team.team.id, inviteeId: bob.id });

      const aliceOverview = await getTeamOverview(db, alice);
      expect(aliceOverview.team?.id).toBe(team.team.id);
      expect(aliceOverview.sentInvitations).toHaveLength(1);
      expect(aliceOverview.sentInvitations[0]?.inviteeId).toBe("bob");

      const bobOverview = await getTeamOverview(db, bob);
      expect(bobOverview.team).toBeNull();
      expect(bobOverview.receivedInvitations).toHaveLength(1);
      expect(bobOverview.receivedInvitations[0]?.inviterId).toBe("alice");
    });
  });

  describe("US7 — rename and delete a team", () => {
    async function createAliceTeam() {
      const res = await createTeam(db, alice, { name: "Binôme Alice" });
      if (!res.ok) throw new Error(res.error);
      return res.team;
    }

    async function joinBob(teamId: string) {
      const sent = await inviteStudent(db, alice, {
        teamId,
        inviteeId: bob.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      const accepted = await respondToInvitation(db, bob, {
        invitationId: sent.invitation.id,
        decision: "accepted",
      });
      if (!accepted.ok) throw new Error(accepted.error);
    }

    async function makePublishedSubject(title: string) {
      const created = await createSubject(db, teacher, {
        title,
        description: "Concevoir une plateforme web pour gérer les PFE.",
        domain: "Informatique",
        specialization: "Génie logiciel",
        keywords: "web, gestion",
        supervisorName: "Karim Enseignant",
        supervisionInfo: "Réunions hebdomadaires.",
        availablePlaces: 2,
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

    async function seedAssignment(teamId: string) {
      const subject = await makePublishedSubject("Plateforme PFE");
      const [application] = await db
        .insert(applications)
        .values({
          id: "application-1",
          teamId,
          subjectId: subject.id,
          submittedBy: alice.id,
          status: "accepted",
        })
        .returning();
      await db.insert(assignments).values({
        id: "assignment-1",
        teamId,
        subjectId: subject.id,
        applicationId: application.id,
        assignedBy: manager.id,
      });
    }

    it("lets the leader rename the team and normalises the name", async () => {
      const team = await createAliceTeam();
      const res = await renameTeam(db, alice, {
        teamId: team.id,
        name: "  Les   Innovateurs  ",
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.team.name).toBe("Les Innovateurs");
      const stored = await db
        .select({ name: teams.name })
        .from(teams)
        .where(eq(teams.id, team.id));
      expect(stored[0]?.name).toBe("Les Innovateurs");
    });

    it("refuses a rename by a simple member or an outsider", async () => {
      const team = await createAliceTeam();
      await joinBob(team.id);
      await expect(
        renameTeam(db, bob, { teamId: team.id, name: "Autre nom" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        renameTeam(db, carol, { teamId: team.id, name: "Autre nom" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const stored = await db
        .select({ name: teams.name })
        .from(teams)
        .where(eq(teams.id, team.id));
      expect(stored[0]?.name).toBe("Binôme Alice");
    });

    it("returns a clean error when the team does not exist", async () => {
      const res = await renameTeam(db, alice, {
        teamId: "missing-team",
        name: "Nouveau nom",
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("introuvable");
    });

    it("lets the leader delete the team and cascades members, invitations and applications", async () => {
      const team = await createAliceTeam();
      // Carol is invited first (still pending when the team gets deleted).
      const sent = await inviteStudent(db, alice, {
        teamId: team.id,
        inviteeId: carol.id,
      });
      if (!sent.ok) throw new Error(sent.error);
      await joinBob(team.id);
      const subject = await makePublishedSubject("Sujet candidaté");
      await db.insert(applications).values({
        teamId: team.id,
        subjectId: subject.id,
        submittedBy: alice.id,
        status: "pending",
      });

      const res = await deleteTeam(db, alice, { teamId: team.id });
      expect(res.ok).toBe(true);

      expect(await db.select().from(teams)).toHaveLength(0);
      expect(await db.select().from(teamMembers)).toHaveLength(0);
      expect(await db.select().from(teamInvitations)).toHaveLength(0);
      expect(await db.select().from(applications)).toHaveLength(0);

      // Both students are free to create or join a new team.
      const aliceOverview = await getTeamOverview(db, alice);
      expect(aliceOverview.team).toBeNull();
      const bobOverview = await getTeamOverview(db, bob);
      expect(bobOverview.team).toBeNull();
      const newTeam = await createTeam(db, bob, { name: "Nouveau binôme" });
      expect(newTeam.ok).toBe(true);
    });

    it("refuses a deletion by a simple member or an outsider", async () => {
      const team = await createAliceTeam();
      await joinBob(team.id);
      await expect(
        deleteTeam(db, bob, { teamId: team.id }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        deleteTeam(db, carol, { teamId: team.id }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect(await db.select().from(teams)).toHaveLength(1);
    });

    it("refuses to delete a team that is already assigned to a subject", async () => {
      const team = await createAliceTeam();
      await joinBob(team.id);
      await seedAssignment(team.id);

      const res = await deleteTeam(db, alice, { teamId: team.id });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("déjà affectée");
        expect(res.error).toContain("Plateforme PFE");
      }
      expect(await db.select().from(teams)).toHaveLength(1);
      expect(await db.select().from(assignments)).toHaveLength(1);
    });

    it("still allows renaming a team that is already assigned", async () => {
      const team = await createAliceTeam();
      await joinBob(team.id);
      await seedAssignment(team.id);
      const res = await renameTeam(db, alice, {
        teamId: team.id,
        name: "Binôme renommé",
      });
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.team.name).toBe("Binôme renommé");
    });
  });
});
