import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  downloadGraduationDocumentSchema,
  graduationAtSchema,
  graduationIdSchema,
  publishGraduationResultsSchema,
  scheduleGraduationSchema,
  submitEvaluationSchema,
  submitFinalDossierSchema,
  verifyDossierSchema,
} from "./graduations.schemas";

const JURY = [
  { userId: "t1", role: "president" },
  { userId: "t2", role: "supervisor" },
  { userId: "t3", role: "examiner" },
];

describe("Module 5 — graduation validation schemas", () => {
  it("validates the UTC graduation datetime input", () => {
    expect(v.safeParse(graduationAtSchema, "2099-06-20T09:30").success).toBe(true);
    expect(v.safeParse(graduationAtSchema, "2099-06-20").success).toBe(false);
    expect(v.safeParse(graduationAtSchema, "2099-13-20T09:30").success).toBe(false);
  });

  it("accepts a full final dossier submission and rejects unknown fields", () => {
    expect(
      v.safeParse(submitFinalDossierSchema, {
        projectId: "a1",
        reportDocumentId: "d1",
        presentationDocumentId: "d2",
        repositoryUrl: "https://github.com/univ/pfe",
        jiraBoardUrl: "https://jira.univ.edu/boards/1",
        notes: "Dossier final complet.",
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(submitFinalDossierSchema, {
        projectId: "a1",
        reportDocumentId: "d1",
        presentationDocumentId: "d2",
        status: "submitted",
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(submitFinalDossierSchema, {
        projectId: "a1",
        reportDocumentId: "d1",
        presentationDocumentId: "d2",
        repositoryUrl: "not-a-url",
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(submitFinalDossierSchema, {
        projectId: "a1",
        reportDocumentId: "d1",
      }).success,
    ).toBe(false);
  });

  it("validates dossier verification and document download inputs", () => {
    expect(
      v.safeParse(verifyDossierSchema, {
        graduationId: "g1",
        decision: "correction_requested",
        comment: "Rapport à corriger.",
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(verifyDossierSchema, { graduationId: "g1", decision: "approved" }).success,
    ).toBe(false);
    expect(
      v.safeParse(downloadGraduationDocumentSchema, {
        graduationId: "g1",
        documentId: "d1",
      }).success,
    ).toBe(true);
    expect(v.safeParse(graduationIdSchema, { graduationId: "  " }).success).toBe(false);
  });

  it("validates scheduling input including jury and bounds", () => {
    const valid = {
      graduationId: "g1",
      scheduledAt: "2099-06-20T09:00",
      durationMinutes: 60,
      room: "Salle A",
      jury: JURY,
    };
    expect(v.safeParse(scheduleGraduationSchema, valid).success).toBe(true);
    expect(
      v.safeParse(scheduleGraduationSchema, {
        ...valid,
        jury: JURY.slice(0, 2),
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(scheduleGraduationSchema, {
        ...valid,
        jury: [{ userId: "t1", role: "student" }, ...JURY.slice(1)],
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(scheduleGraduationSchema, { ...valid, durationMinutes: 300 }).success,
    ).toBe(false);
    expect(
      v.safeParse(scheduleGraduationSchema, { ...valid, room: "   " }).success,
    ).toBe(false);
  });

  it("validates evaluation and publication inputs", () => {
    expect(
      v.safeParse(submitEvaluationSchema, {
        graduationId: "g1",
        score: 15.5,
        appreciation: "Très bon travail.",
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(submitEvaluationSchema, {
        graduationId: "g1",
        score: 20.5,
        appreciation: "Parfait.",
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(submitEvaluationSchema, {
        graduationId: "g1",
        score: 12,
        appreciation: "",
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(publishGraduationResultsSchema, {
        graduationId: "g1",
        deliberation: "Admis à l'unanimité.",
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(publishGraduationResultsSchema, {
        graduationId: "g1",
        deliberation: " ",
        finalGrade: 20,
      }).success,
    ).toBe(false);
  });
});
