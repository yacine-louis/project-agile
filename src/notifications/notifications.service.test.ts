import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { notifications, relations, users } from "~/db/schema";
import { createSubject, setSubjectPublished, validateSubject } from "~/subjects/subjects.service.server";
import {
  createTeam,
  inviteStudent,
  respondToInvitation,
} from "~/teams/teams.service.server";
import { reviewApplication, submitApplication } from "~/applications/applications.service.server";
import { assignSupervisor, listAssignments } from "~/assignments/assignments.service.server";
import {
  createComment,
  createMilestone,
  requestMeeting,
  decideMeeting,
  reviewDocument,
  uploadDocument,
} from "~/projects/projects.service.server";
import type { DocumentStorage } from "~/projects/documentStorage.server";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notifications.service.server";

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
  supervisorName: "Sara Encadrante",
  supervisionInfo: "Réunions hebdomadaires.",
  availablePlaces: 3,
};

const FILE_BYTES = new TextEncoder().encode("%PDF-1.4 contenu de test");

describe("Module 6 — notifications service", () => {
  let db: DB;
  let closeDb: () => void;
  let storage: ReturnType<typeof memoryStorage>;
  let alice: PublicUser;
  let bob: PublicUser;
  let carol: PublicUser;
  let dave: PublicUser;
  let outsider: PublicUser;
  let supervisor: PublicUser;
  let teacher: PublicUser;
  let manager: PublicUser;
  let subjectId: string;
  let projectId: string;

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

  async function clearNotifications() {
    await db.delete(notifications);
  }

  async function makePublishedSubject(title: string, by: PublicUser) {
    const created = await createSubject(db, by, {
      ...SUBJECT_INPUT,
      title,
      supervisorName: by.name,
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
    supervisor = await makeUser("supervisor", "supervisor1", "Sara Encadrante");
    teacher = await makeUser("teacher", "teacher1", "Karim Enseignant");
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");

    subjectId = await makePublishedSubject("Sujet principal", supervisor);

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
      subjectId,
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

    // Second complete team, kept free for application tests.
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

    await clearNotifications();
  });

  afterEach(() => closeDb());

  it("notifies the proposer of subject validation and rejection", async () => {
    const rejected = await createSubject(db, teacher, {
      ...SUBJECT_INPUT,
      title: "Sujet rejeté",
      supervisorName: teacher.name,
    });
    if (!rejected.ok) throw new Error(rejected.error);
    const acceptedProposal = await createSubject(db, teacher, {
      ...SUBJECT_INPUT,
      title: "Sujet accepté",
      supervisorName: teacher.name,
    });
    if (!acceptedProposal.ok) throw new Error(acceptedProposal.error);
    await clearNotifications();

    await validateSubject(db, manager, {
      id: rejected.subject.id,
      decision: "rejected",
      comment: "Hors thématique.",
    });
    await validateSubject(db, manager, {
      id: acceptedProposal.subject.id,
      decision: "accepted",
      comment: "Bon sujet.",
    });

    const teacherList = await listNotifications(db, teacher);
    expect(
      teacherList.notifications.some(
        (item) =>
          item.type === "subject_rejected" &&
          item.title.includes("Sujet rejeté") &&
          item.body.includes("Hors thématique"),
      ),
    ).toBe(true);
    expect(
      teacherList.notifications.some(
        (item) =>
          item.type === "subject_validated" &&
          item.title.includes("Sujet accepté"),
      ),
    ).toBe(true);
    expect(teacherList.notifications.every((item) => item.link === "/dashboard/my-subjects")).toBe(
      true,
    );

    const aliceList = await listNotifications(db, alice);
    expect(
      aliceList.notifications.some((item) => item.type === "subject_validated"),
    ).toBe(false);
  });

  it("notifies invitees and inviters about team invitations", async () => {
    const erin = await makeUser("student", "erin", "Erin Étudiante");
    const frank = await makeUser("student", "frank", "Frank Étudiant");
    const team = await createTeam(db, erin, { name: "Binôme 3" });
    if (!team.ok) throw new Error(team.error);
    await clearNotifications();

    const inv = await inviteStudent(db, erin, {
      teamId: team.team.id,
      inviteeId: frank.id,
    });
    if (!inv.ok) throw new Error(inv.error);

    const frankList = await listNotifications(db, frank);
    expect(frankList.notifications[0]).toMatchObject({
      type: "invitation_received",
      link: "/dashboard/my-team",
    });
    expect(frankList.unreadCount).toBe(1);

    await respondToInvitation(db, frank, {
      invitationId: inv.invitation.id,
      decision: "accepted",
    });
    const erinList = await listNotifications(db, erin);
    expect(
      erinList.notifications.some((item) => item.type === "invitation_response"),
    ).toBe(true);
  });

  it("notifies concerned users about application submission and decisions", async () => {
    const secondSubjectId = await makePublishedSubject("Sujet secondaire", supervisor);
    const thirdSubjectId = await makePublishedSubject("Sujet tertiaire", supervisor);
    await clearNotifications();

    const app1 = await submitApplication(db, carol, {
      subjectId: secondSubjectId,
      message: "",
    });
    if (!app1.ok) throw new Error(app1.error);
    const app2 = await submitApplication(db, carol, {
      subjectId: thirdSubjectId,
      message: "",
    });
    if (!app2.ok) throw new Error(app2.error);

    const supervisorList = await listNotifications(db, supervisor);
    expect(
      supervisorList.notifications.filter(
        (item) => item.type === "application_submitted",
      ),
    ).toHaveLength(2);

    await clearNotifications();
    const accepted = await reviewApplication(db, manager, {
      applicationId: app1.application.id,
      decision: "accepted",
      comment: "Bienvenue",
    });
    if (!accepted.ok) throw new Error(accepted.error);

    const carolList = await listNotifications(db, carol);
    const daveList = await listNotifications(db, dave);
    const aliceList = await listNotifications(db, alice);
    expect(
      carolList.notifications.filter((item) => item.type === "application_accepted"),
    ).toHaveLength(1);
    expect(
      carolList.notifications.filter((item) => item.type === "application_rejected"),
    ).toHaveLength(1);
    expect(daveList.notifications).toHaveLength(2);
    expect(aliceList.notifications).toHaveLength(0);
  });

  it("notifies team and supervisor about meetings and documents", async () => {
    const meeting = await requestMeeting(db, alice, {
      projectId,
      proposedAt: "2027-01-10T10:00",
      agenda: "Point d'avancement",
      location: "Bureau 12",
    });
    if (!meeting.ok) throw new Error(meeting.error);

    const supervisorList = await listNotifications(db, supervisor);
    expect(
      supervisorList.notifications.some((item) => item.type === "meeting_requested"),
    ).toBe(true);

    await clearNotifications();
    const decision = await decideMeeting(db, supervisor, {
      projectId,
      meetingId: meeting.data.id,
      decision: "accepted",
      responseNote: "Confirmé",
    });
    if (!decision.ok) throw new Error(decision.error);

    for (const student of [alice, bob]) {
      const list = await listNotifications(db, student);
      expect(
        list.notifications.some((item) => item.type === "meeting_accepted"),
      ).toBe(true);
    }

    await clearNotifications();
    const upload = await uploadDocument(
      db,
      alice,
      {
        projectId,
        deliverableType: "report",
        title: "Rapport v1",
        milestoneId: null,
        fileName: "rapport.pdf",
        mimeType: "application/pdf",
        fileSize: FILE_BYTES.length,
      },
      FILE_BYTES,
      storage,
    );
    if (!upload.ok) throw new Error(upload.error);

    const supervisorAfterUpload = await listNotifications(db, supervisor);
    expect(
      supervisorAfterUpload.notifications.some(
        (item) => item.type === "document_uploaded",
      ),
    ).toBe(true);

    await clearNotifications();
    const review = await reviewDocument(db, supervisor, {
      projectId,
      documentId: upload.data.id,
      decision: "revision_requested",
      comment: "À compléter.",
    });
    if (!review.ok) throw new Error(review.error);
    const aliceAfterReview = await listNotifications(db, alice);
    expect(
      aliceAfterReview.notifications.some(
        (item) => item.type === "document_revision_requested",
      ),
    ).toBe(true);
  });

  it("notifies the team about milestones and comments", async () => {
    const milestone = await createMilestone(db, supervisor, {
      projectId,
      title: "Jalon 1",
      description: "",
      dueDate: "2027-06-30",
    });
    if (!milestone.ok) throw new Error(milestone.error);

    for (const student of [alice, bob]) {
      const list = await listNotifications(db, student);
      expect(
        list.notifications.some((item) => item.type === "milestone_created"),
      ).toBe(true);
    }

    await clearNotifications();
    const comment = await createComment(db, supervisor, {
      projectId,
      documentId: null,
      body: "Merci de préparer la démo.",
    });
    if (!comment.ok) throw new Error(comment.error);

    const aliceList = await listNotifications(db, alice);
    expect(
      aliceList.notifications.some((item) => item.type === "comment_created"),
    ).toBe(true);
  });

  it("generates due-soon and overdue reminders once per milestone", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const soon = await createMilestone(db, supervisor, {
      projectId,
      title: "Jalon proche",
      description: "",
      dueDate: tomorrow,
    });
    if (!soon.ok) throw new Error(soon.error);
    const overdue = await createMilestone(db, supervisor, {
      projectId,
      title: "Jalon dépassé",
      description: "",
      dueDate: yesterday,
    });
    if (!overdue.ok) throw new Error(overdue.error);
    await clearNotifications();

    const first = await listNotifications(db, alice, { now: new Date() });
    const types = first.notifications.map((item) => item.type);
    expect(types).toContain("milestone_due_soon");
    expect(types).toContain("milestone_overdue");
    expect(first.unreadCount).toBe(2);

    const second = await listNotifications(db, alice, { now: new Date() });
    expect(second.notifications).toHaveLength(2);

    const supervisorList = await listNotifications(db, supervisor, {
      now: new Date(),
    });
    expect(
      supervisorList.notifications.some(
        (item) => item.type === "milestone_due_soon",
      ),
    ).toBe(true);

    const outsiderList = await listNotifications(db, outsider, {
      now: new Date(),
    });
    expect(outsiderList.notifications).toHaveLength(0);
  });

  it("only lets a user read and mark their own notifications", async () => {
    const other = await createSubject(db, teacher, {
      ...SUBJECT_INPUT,
      title: "Sujet à rejeter",
      supervisorName: teacher.name,
    });
    if (!other.ok) throw new Error(other.error);
    await validateSubject(db, manager, {
      id: other.subject.id,
      decision: "rejected",
      comment: "",
    });
    const teacherList = await listNotifications(db, teacher);
    const notificationId = teacherList.notifications[0]!.id;

    await expect(listNotifications(db, null)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    const foreign = await markNotificationRead(db, alice, {
      notificationId,
    });
    expect(foreign.ok).toBe(false);
    const stillUnread = await getUnreadNotificationCount(db, teacher);
    expect(stillUnread).toBe(1);

    const own = await markNotificationRead(db, teacher, { notificationId });
    expect(own.ok).toBe(true);
    expect(await getUnreadNotificationCount(db, teacher)).toBe(0);

    // Create two more and mark all read.
    for (const title of ["Sujet rejeté 2", "Sujet rejeté 3"]) {
      const created = await createSubject(db, teacher, {
        ...SUBJECT_INPUT,
        title,
        supervisorName: teacher.name,
      });
      if (!created.ok) throw new Error(created.error);
      await validateSubject(db, manager, {
        id: created.subject.id,
        decision: "rejected",
        comment: "",
      });
    }
    expect(await getUnreadNotificationCount(db, teacher)).toBe(2);
    const all = await markAllNotificationsRead(db, teacher);
    expect(all.ok).toBe(true);
    expect(await getUnreadNotificationCount(db, teacher)).toBe(0);
  });
});
