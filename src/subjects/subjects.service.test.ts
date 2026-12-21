import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "~/auth/authorize.server";
import type { PublicUser, Role } from "~/auth/roles";
import type { DB } from "~/db/client";
import { relations, subjects, users } from "~/db/schema";
import {
  EMPTY_CATALOG_FILTERS,
  type SubjectProposalDTO,
} from "./subject.constants";
import {
  createSubjectSchema,
  type CreateSubjectInput,
} from "./subjects.schemas";
import {
  createSubject,
  listOwnSubjects,
  listPublishedSubjects,
  listSubmittedSubjects,
  setSubjectPublished,
  updateOwnSubject,
  validateSubject,
} from "./subjects.service.server";

/**
 * Module 2 — integration tests for the subject proposal service.
 *
 * Runs against an in-memory SQLite database created from the real Drizzle
 * migrations, so the schema, foreign keys and SQL queries are exercised.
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

const SAMPLE: CreateSubjectInput = {
  title: "Plateforme de gestion des PFE",
  description:
    "Concevoir une plateforme web pour gérer les projets de fin d'études.",
  domain: "Informatique",
  specialization: "Génie logiciel",
  keywords: "web, gestion, pfe",
  supervisorName: "Karim Enseignant",
  supervisionInfo: "Réunions hebdomadaires et suivi continu.",
  availablePlaces: 2,
};

function makeInput(overrides: Partial<CreateSubjectInput> = {}): CreateSubjectInput {
  return { ...SAMPLE, ...overrides };
}

describe("Module 2 — subject proposals service", () => {
  let db: DB;
  let closeDb: () => void;
  let teacher: PublicUser;
  let teacher2: PublicUser;
  let supervisor: PublicUser;
  let student: PublicUser;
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

  async function createProposal(
    actor: PublicUser,
    overrides: Partial<CreateSubjectInput> = {},
  ): Promise<SubjectProposalDTO> {
    // Validate through the real schema just like the server function does.
    const result = await createSubject(
      db,
      actor,
      v.parse(createSubjectSchema, makeInput(overrides)),
    );
    if (!result.ok) throw new Error(result.error);
    return result.subject;
  }

  async function acceptAndPublish(proposalId: string): Promise<SubjectProposalDTO> {
    const accepted = await validateSubject(db, manager, {
      id: proposalId,
      decision: "accepted",
      comment: "",
    });
    if (!accepted.ok) throw new Error(accepted.error);
    const published = await setSubjectPublished(db, manager, {
      id: proposalId,
      published: true,
    });
    if (!published.ok) throw new Error(published.error);
    return published.subject;
  }

  beforeEach(async () => {
    const ctx = createTestDb();
    db = ctx.db;
    closeDb = ctx.close;
    teacher = await makeUser("teacher", "teacher1", "Karim Enseignant");
    teacher2 = await makeUser("teacher", "teacher2", "Nadia Autre");
    supervisor = await makeUser("supervisor", "supervisor1", "Sara Encadrante");
    student = await makeUser("student", "student1", "Alice Étudiante");
    manager = await makeUser("responsable", "manager1", "Mohamed Responsable");
  });

  afterEach(() => closeDb());

  describe("US1 — propose a PFE subject", () => {
    it("creates a proposal with all information and a pending status", async () => {
      const result = await createSubject(db, teacher, makeInput());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const { subject } = result;
      expect(subject.title).toBe(SAMPLE.title);
      expect(subject.description).toBe(SAMPLE.description);
      expect(subject.domain).toBe("Informatique");
      expect(subject.specialization).toBe("Génie logiciel");
      expect(subject.supervisorName).toBe("Karim Enseignant");
      expect(subject.supervisionInfo).toBe(SAMPLE.supervisionInfo);
      expect(subject.availablePlaces).toBe(2);
      expect(subject.keywords).toEqual(["web", "gestion", "pfe"]);
      expect(subject.status).toBe("pending");
      expect(subject.published).toBe(false);
      expect(subject.proposedBy).toBe(teacher.id);
      expect(subject.proposerName).toBe("Karim Enseignant");
      expect(subject.validatedBy).toBeNull();
      expect(subject.validatedAt).toBeNull();
      expect(subject.publishedAt).toBeNull();
    });

    it("allows teachers and supervisors to propose", async () => {
      const byTeacher = await createSubject(db, teacher, makeInput());
      const bySupervisor = await createSubject(
        db,
        supervisor,
        makeInput({ title: "Sujet encadrant" }),
      );
      expect(byTeacher.ok).toBe(true);
      expect(bySupervisor.ok).toBe(true);
    });

    it("forbids students, the manager and unauthenticated callers", async () => {
      await expect(createSubject(db, student, makeInput())).rejects.toThrow(
        ForbiddenError,
      );
      await expect(createSubject(db, manager, makeInput())).rejects.toThrow(
        ForbiddenError,
      );
      await expect(createSubject(db, null, makeInput())).rejects.toThrow(
        UnauthorizedError,
      );
    });

    it("merges duplicate keywords and trims values on save", async () => {
      const subject = await createProposal(teacher, {
        title: "  Sujet test  ",
        keywords: "Web, web , SQL,  sql ",
      });
      expect(subject.title).toBe("Sujet test");
      expect(subject.keywords).toEqual(["Web", "SQL"]);
    });
  });

  describe("US2 — modify a subject proposal", () => {
    it("lets the owner consult only their own proposals", async () => {
      const own = await createProposal(teacher, { title: "Sujet A" });
      await createProposal(teacher2, { title: "Sujet B" });

      const teacherList = await listOwnSubjects(db, teacher);
      expect(teacherList.map((s) => s.id)).toEqual([own.id]);
      const otherList = await listOwnSubjects(db, teacher2);
      expect(otherList.map((s) => s.title)).toEqual(["Sujet B"]);
      expect(otherList.some((s) => s.id === own.id)).toBe(false);
    });

    it("forbids students, managers and unauthenticated callers from listing own proposals", async () => {
      await expect(listOwnSubjects(db, student)).rejects.toThrow(ForbiddenError);
      await expect(listOwnSubjects(db, manager)).rejects.toThrow(ForbiddenError);
      await expect(listOwnSubjects(db, null)).rejects.toThrow(UnauthorizedError);
    });

    it("saves modified information for the owner", async () => {
      const created = await createProposal(teacher);
      const result = await updateOwnSubject(db, teacher, {
        id: created.id,
        ...makeInput({
          title: "Titre corrigé",
          description: "Description mise à jour du sujet de PFE.",
          domain: "Data",
          specialization: "Data Science",
          keywords: "data, ml",
          supervisorName: "Karim Enseignant",
          supervisionInfo: "Suivi par visioconférence.",
          availablePlaces: 4,
        }),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.subject.id).toBe(created.id);
      expect(result.subject.title).toBe("Titre corrigé");
      expect(result.subject.description).toBe("Description mise à jour du sujet de PFE.");
      expect(result.subject.domain).toBe("Data");
      expect(result.subject.specialization).toBe("Data Science");
      expect(result.subject.keywords).toEqual(["data", "ml"]);
      expect(result.subject.supervisionInfo).toBe("Suivi par visioconférence.");
      expect(result.subject.availablePlaces).toBe(4);
    });

    it("resets an accepted and published proposal to pending and unpublishes it after modification", async () => {
      const created = await createProposal(teacher);
      const accepted = await validateSubject(db, manager, {
        id: created.id,
        decision: "accepted",
        comment: "Bon sujet",
      });
      expect(accepted.ok).toBe(true);
      await setSubjectPublished(db, manager, { id: created.id, published: true });
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(1);

      const updated = await updateOwnSubject(db, teacher, {
        id: created.id,
        ...makeInput({ title: "Titre modifié après publication" }),
      });
      expect(updated.ok).toBe(true);
      if (!updated.ok) return;
      expect(updated.subject.status).toBe("pending");
      expect(updated.subject.published).toBe(false);
      expect(updated.subject.validatedBy).toBeNull();
      expect(updated.subject.validatorName).toBeNull();
      expect(updated.subject.validatedAt).toBeNull();
      expect(updated.subject.decisionComment).toBeNull();
      expect(updated.subject.publishedAt).toBeNull();
      // No longer visible to students until re-validated and re-published.
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(0);
    });

    it("prevents another teacher, a student, the manager or an anonymous user from modifying the proposal", async () => {
      const created = await createProposal(teacher);
      const payload = { id: created.id, ...makeInput({ title: "Tentative" }) };
      await expect(updateOwnSubject(db, teacher2, payload)).rejects.toThrow(
        ForbiddenError,
      );
      await expect(updateOwnSubject(db, student, payload)).rejects.toThrow(
        ForbiddenError,
      );
      await expect(updateOwnSubject(db, manager, payload)).rejects.toThrow(
        ForbiddenError,
      );
      await expect(updateOwnSubject(db, null, payload)).rejects.toThrow(
        UnauthorizedError,
      );
      const [row] = await listOwnSubjects(db, teacher);
      expect(row?.title).toBe(SAMPLE.title);
      expect(row?.status).toBe("pending");
    });

    it("returns an error when the proposal does not exist", async () => {
      const result = await updateOwnSubject(db, teacher, {
        id: "missing-id",
        ...makeInput(),
      });
      expect(result).toEqual({ ok: false, error: "Proposition introuvable." });
    });
  });

  describe("US3 — consult submitted proposals", () => {
    it("lets the manager consult every proposal with full details and distinguishable statuses", async () => {
      const pending = await createProposal(teacher, { title: "Sujet en attente" });
      const toAccept = await createProposal(teacher2, { title: "Sujet à accepter" });
      const toReject = await createProposal(supervisor, { title: "Sujet à rejeter" });
      await validateSubject(db, manager, {
        id: toAccept.id,
        decision: "accepted",
        comment: "Validé",
      });
      await validateSubject(db, manager, {
        id: toReject.id,
        decision: "rejected",
        comment: "Hors périmètre",
      });

      const list = await listSubmittedSubjects(db, manager);
      expect(list).toHaveLength(3);
      const byId = new Map(list.map((s) => [s.id, s]));
      expect(byId.get(pending.id)?.status).toBe("pending");
      expect(byId.get(toAccept.id)?.status).toBe("accepted");
      expect(byId.get(toReject.id)?.status).toBe("rejected");

      const accepted = byId.get(toAccept.id)!;
      expect(accepted.title).toBe("Sujet à accepter");
      expect(accepted.description).toBe(SAMPLE.description);
      expect(accepted.domain).toBe("Informatique");
      expect(accepted.specialization).toBe("Génie logiciel");
      expect(accepted.supervisorName).toBe("Karim Enseignant");
      expect(accepted.supervisionInfo).toBe(SAMPLE.supervisionInfo);
      expect(accepted.availablePlaces).toBe(2);
      expect(accepted.proposerEmail).toBe("teacher2@univ.edu");
      expect(accepted.validatorName).toBe("Mohamed Responsable");
      expect(accepted.validatedAt).not.toBeNull();
      expect(accepted.decisionComment).toBe("Validé");
    });

    it("rejects teachers, students and anonymous callers", async () => {
      await expect(listSubmittedSubjects(db, teacher)).rejects.toThrow(ForbiddenError);
      await expect(listSubmittedSubjects(db, student)).rejects.toThrow(ForbiddenError);
      await expect(listSubmittedSubjects(db, null)).rejects.toThrow(UnauthorizedError);
    });
  });

  describe("US4 — validate subject proposals", () => {
    it("accepts a pending proposal and records the decision", async () => {
      const created = await createProposal(teacher);
      const result = await validateSubject(db, manager, {
        id: created.id,
        decision: "accepted",
        comment: "  Sujet pertinent  ",
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.subject.status).toBe("accepted");
      expect(result.subject.published).toBe(false);
      expect(result.subject.validatedBy).toBe(manager.id);
      expect(result.subject.validatorName).toBe("Mohamed Responsable");
      expect(result.subject.validatedAt).not.toBeNull();
      expect(result.subject.decisionComment).toBe("Sujet pertinent");
    });

    it("rejects a pending proposal and keeps it out of the catalogue", async () => {
      const created = await createProposal(teacher);
      const result = await validateSubject(db, manager, {
        id: created.id,
        decision: "rejected",
        comment: "Sujet trop vague",
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.subject.status).toBe("rejected");
      expect(result.subject.published).toBe(false);
      expect(result.subject.decisionComment).toBe("Sujet trop vague");

      const publishAttempt = await setSubjectPublished(db, manager, {
        id: created.id,
        published: true,
      });
      expect(publishAttempt.ok).toBe(false);
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(0);
    });

    it("does not allow validating a proposal twice", async () => {
      const created = await createProposal(teacher);
      await validateSubject(db, manager, {
        id: created.id,
        decision: "accepted",
        comment: "",
      });
      const second = await validateSubject(db, manager, {
        id: created.id,
        decision: "rejected",
        comment: "",
      });
      expect(second.ok).toBe(false);
    });

    it("returns an error for an unknown proposal", async () => {
      expect(
        await validateSubject(db, manager, {
          id: "missing",
          decision: "accepted",
          comment: "",
        }),
      ).toEqual({ ok: false, error: "Proposition introuvable." });
    });

    it("makes an accepted proposal eligible for publication and lets the manager publish/unpublish it", async () => {
      const created = await createProposal(teacher);
      const accepted = await validateSubject(db, manager, {
        id: created.id,
        decision: "accepted",
        comment: "",
      });
      expect(accepted.ok).toBe(true);
      // Accepted but not yet published: not in the student catalogue yet.
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(0);

      const published = await setSubjectPublished(db, manager, {
        id: created.id,
        published: true,
      });
      expect(published.ok).toBe(true);
      if (published.ok) {
        expect(published.subject.published).toBe(true);
        expect(published.subject.publishedAt).not.toBeNull();
      }
      expect((await listPublishedSubjects(db, student)).subjects.map((s) => s.id)).toEqual([
        created.id,
      ]);

      const unpublished = await setSubjectPublished(db, manager, {
        id: created.id,
        published: false,
      });
      expect(unpublished.ok).toBe(true);
      if (unpublished.ok) {
        expect(unpublished.subject.published).toBe(false);
        expect(unpublished.subject.publishedAt).toBeNull();
      }
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(0);
    });

    it("refuses to publish a pending proposal", async () => {
      const created = await createProposal(teacher);
      const result = await setSubjectPublished(db, manager, {
        id: created.id,
        published: true,
      });
      expect(result.ok).toBe(false);
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(0);
    });

    it("allows only the PFE manager to validate or publish", async () => {
      const created = await createProposal(teacher);
      const decision = { id: created.id, decision: "accepted" as const, comment: "" };
      await expect(validateSubject(db, teacher, decision)).rejects.toThrow(ForbiddenError);
      await expect(validateSubject(db, student, decision)).rejects.toThrow(ForbiddenError);
      await expect(validateSubject(db, null, decision)).rejects.toThrow(UnauthorizedError);

      await validateSubject(db, manager, decision);
      for (const actor of [teacher, student, null]) {
        await expect(
          setSubjectPublished(db, actor, { id: created.id, published: true }),
        ).rejects.toThrow(actor ? ForbiddenError : UnauthorizedError);
      }
    });
  });

  describe("US5 — publish the subject catalogue", () => {
    it("shows only accepted, published and available subjects to students", async () => {
      const pending = await createProposal(teacher, { title: "En attente" });
      const acceptedUnpublished = await createProposal(teacher, {
        title: "Accepté non publié",
      });
      const rejected = await createProposal(teacher, { title: "Rejeté" });
      const visible = await createProposal(teacher, { title: "Visible" });

      await validateSubject(db, manager, {
        id: acceptedUnpublished.id,
        decision: "accepted",
        comment: "",
      });
      await validateSubject(db, manager, {
        id: rejected.id,
        decision: "rejected",
        comment: "",
      });
      await acceptAndPublish(visible.id);

      const catalog = await listPublishedSubjects(db, student);
      expect(catalog.subjects.map((s) => s.id)).toEqual([visible.id]);
      expect(catalog.subjects.some((s) => s.id === pending.id)).toBe(false);
      expect(catalog.subjects.some((s) => s.id === acceptedUnpublished.id)).toBe(false);
      expect(catalog.subjects.some((s) => s.id === rejected.id)).toBe(false);

      const item = catalog.subjects[0]!;
      expect(item.title).toBe("Visible");
      expect(item.description).toBe(SAMPLE.description);
      expect(item.domain).toBe("Informatique");
      expect(item.specialization).toBe("Génie logiciel");
      expect(item.supervisorName).toBe("Karim Enseignant");
      expect(item.supervisionInfo).toBe(SAMPLE.supervisionInfo);
      expect(item.availablePlaces).toBe(2);
      expect(item.keywords).toEqual(["web", "gestion", "pfe"]);
      expect(item.publishedAt).not.toBeNull();
      // No private proposer/validation internals in the public payload.
      expect("proposerEmail" in item).toBe(false);
      expect("proposedBy" in item).toBe(false);
      expect("decisionComment" in item).toBe(false);
    });

    it("hides a published subject when no places remain", async () => {
      const created = await createProposal(teacher);
      await acceptAndPublish(created.id);
      await db
        .update(subjects)
        .set({ availablePlaces: 0 })
        .where(eq(subjects.id, created.id));
      expect((await listPublishedSubjects(db, student)).subjects).toHaveLength(0);
    });

    it("requires authentication and the read-catalogue permission", async () => {
      await expect(listPublishedSubjects(db, null)).rejects.toThrow(UnauthorizedError);
      await expect(listPublishedSubjects(db, student)).resolves.toMatchObject({
        subjects: [],
      });
      await expect(listPublishedSubjects(db, teacher)).resolves.toMatchObject({
        subjects: [],
      });
    });
  });

  describe("US6 — search and filter subjects", () => {
    let web: SubjectProposalDTO;
    let health: SubjectProposalDTO;
    let network: SubjectProposalDTO;

    beforeEach(async () => {
      web = await createProposal(teacher, {
        title: "Plateforme web de gestion",
        description: "Application de gestion des projets.",
        domain: "Informatique",
        specialization: "Génie logiciel",
        keywords: "web, pfe",
        supervisorName: "Karim Enseignant",
      });
      health = await createProposal(supervisor, {
        title: "Assistant IA médical",
        description: "Aide au diagnostic par apprentissage automatique.",
        domain: "Santé",
        specialization: "Intelligence artificielle",
        keywords: "ia, santé",
        supervisorName: "Sara Encadrante",
      });
      network = await createProposal(teacher, {
        title: "Sécurisation des réseaux",
        description: "Audit et durcissement d'infrastructures réseau.",
        domain: "Informatique",
        specialization: "Cybersécurité",
        keywords: "réseaux, sécurité",
        supervisorName: "Karim Enseignant",
      });
      await acceptAndPublish(web.id);
      await acceptAndPublish(health.id);
      await acceptAndPublish(network.id);
    });

    function filters(partial: Partial<typeof EMPTY_CATALOG_FILTERS>) {
      return { ...EMPTY_CATALOG_FILTERS, ...partial };
    }

    it("searches by title or relevant keywords", async () => {
      const byTitle = await listPublishedSubjects(db, student, filters({ q: "web" }));
      expect(byTitle.subjects.map((s) => s.id)).toEqual([web.id]);

      const byKeyword = await listPublishedSubjects(db, student, filters({ q: "sécurité" }));
      expect(byKeyword.subjects.map((s) => s.id)).toEqual([network.id]);

      const caseInsensitive = await listPublishedSubjects(db, student, filters({ q: "IA" }));
      expect(caseInsensitive.subjects.map((s) => s.id)).toEqual([health.id]);
    });

    it("filters by domain, specialization and supervisor", async () => {
      const byDomain = await listPublishedSubjects(
        db,
        student,
        filters({ domain: "Informatique" }),
      );
      expect(byDomain.subjects.map((s) => s.id).sort()).toEqual(
        [web.id, network.id].sort(),
      );

      const bySpecialization = await listPublishedSubjects(
        db,
        student,
        filters({ specialization: "Cybersécurité" }),
      );
      expect(bySpecialization.subjects.map((s) => s.id)).toEqual([network.id]);

      const bySupervisor = await listPublishedSubjects(
        db,
        student,
        filters({ supervisor: "Sara Encadrante" }),
      );
      expect(bySupervisor.subjects.map((s) => s.id)).toEqual([health.id]);
    });

    it("combines filters and supports resetting to all results", async () => {
      const combined = await listPublishedSubjects(
        db,
        student,
        filters({
          q: "réseaux",
          domain: "Informatique",
          specialization: "Cybersécurité",
          supervisor: "Karim Enseignant",
        }),
      );
      expect(combined.subjects.map((s) => s.id)).toEqual([network.id]);

      const noMatch = await listPublishedSubjects(
        db,
        student,
        filters({ domain: "Informatique", supervisor: "Sara Encadrante" }),
      );
      expect(noMatch.subjects).toEqual([]);
      // Filter options stay derived from the entire visible catalogue.
      expect(noMatch.domains).toEqual(["Informatique", "Santé"]);
      expect(noMatch.specializations).toEqual([
        "Cybersécurité",
        "Génie logiciel",
        "Intelligence artificielle",
      ]);

      const reset = await listPublishedSubjects(db, student, EMPTY_CATALOG_FILTERS);
      expect(reset.subjects).toHaveLength(3);
    });
  });
});
