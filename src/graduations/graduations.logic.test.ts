import { describe, expect, it } from "vitest";
import {
  checkDossierVerification,
  checkEvaluationSubmission,
  checkFinalDossier,
  checkJuryComposition,
  checkPublication,
  checkScheduleSlot,
  computeGraduationResult,
  findScheduleConflicts,
  hasTimeOverlap,
  normalizeRoom,
  parseGraduationAtUtc,
  slotEndMs,
  type ScheduleConflictCandidate,
} from "./graduations.logic";

const BASE_SLOT = {
  startMs: Date.parse("2099-06-20T09:00:00.000Z"),
  durationMinutes: 60,
};

function candidate(
  overrides: Partial<ScheduleConflictCandidate> = {},
): ScheduleConflictCandidate {
  return {
    id: "g1",
    assignmentId: "a1",
    startMs: BASE_SLOT.startMs,
    durationMinutes: 60,
    room: "Salle A",
    juryUserIds: ["u1", "u2", "u3"],
    teamMemberIds: ["s1", "s2"],
    ...overrides,
  };
}

describe("Module 5 — graduation pure logic", () => {
  it("parses UTC graduation datetimes and computes half-open slot ends", () => {
    expect(parseGraduationAtUtc("2099-06-20T09:30").toISOString()).toBe(
      "2099-06-20T09:30:00.000Z",
    );
    expect(slotEndMs(BASE_SLOT)).toBe(Date.parse("2099-06-20T10:00:00.000Z"));
    expect(
      hasTimeOverlap(BASE_SLOT, {
        startMs: Date.parse("2099-06-20T10:00:00.000Z"),
        durationMinutes: 60,
      }),
    ).toBe(false);
    expect(
      hasTimeOverlap(BASE_SLOT, {
        startMs: Date.parse("2099-06-20T09:59:00.000Z"),
        durationMinutes: 15,
      }),
    ).toBe(true);
  });

  it("detects room, jury and team conflicts and ignores self / unscheduled rows", () => {
    const others: ScheduleConflictCandidate[] = [
      candidate({
        id: "g2",
        assignmentId: "a2",
        room: "salle a",
        juryUserIds: ["u10", "u11", "u12"],
        teamMemberIds: ["s10", "s11"],
      }),
      candidate({
        id: "g3",
        assignmentId: "a3",
        room: "Salle B",
        juryUserIds: ["u3", "u4", "u5"],
        teamMemberIds: ["s10", "s11"],
      }),
      candidate({
        id: "g4",
        assignmentId: "a4",
        room: "Salle C",
        juryUserIds: ["u6", "u7", "u8"],
        teamMemberIds: ["s2", "s9"],
      }),
      candidate({ id: "g5", assignmentId: "a5", startMs: null }),
      candidate({ id: "g6", assignmentId: "a6", startMs: Date.parse("2099-06-20T10:00:00.000Z") }),
    ];
    expect(findScheduleConflicts(candidate(), others)).toEqual([
      { kind: "room", otherId: "g2", room: "salle a" },
      { kind: "jury", otherId: "g3", userId: "u3" },
      { kind: "team", otherId: "g4" },
    ]);
    expect(findScheduleConflicts(candidate({ startMs: null }), others)).toEqual([]);
    expect(normalizeRoom("  Salle  A  ")).toBe("salle a");
  });

  it("checks final dossier completeness against accepted Module 4 documents", () => {
    const acceptedReport = {
      id: "d1",
      deliverableType: "report" as const,
      reviewStatus: "accepted" as const,
    };
    const acceptedPresentation = {
      id: "d2",
      deliverableType: "presentation" as const,
      reviewStatus: "accepted" as const,
    };
    const base = {
      supervisorAssigned: true,
      reportDocument: acceptedReport,
      presentationDocument: acceptedPresentation,
      openReviewCount: 0,
    };
    expect(checkFinalDossier(base)).toEqual({ ok: true });
    expect(checkFinalDossier({ ...base, supervisorAssigned: false }).ok).toBe(false);
    expect(
      checkFinalDossier({ ...base, reportDocument: { ...acceptedReport, reviewStatus: "pending" } }).ok,
    ).toBe(false);
    expect(
      checkFinalDossier({ ...base, presentationDocument: acceptedReport }).ok,
    ).toBe(false);
    expect(checkFinalDossier({ ...base, openReviewCount: 1 }).ok).toBe(false);
  });

  it("checks dossier verification decisions", () => {
    expect(checkDossierVerification("submitted", "verified", "")).toEqual({ ok: true });
    expect(checkDossierVerification("submitted", "correction_requested", "").ok).toBe(false);
    expect(
      checkDossierVerification("correction_requested", "correction_requested", "Rapport illisible."),
    ).toEqual({ ok: true });
    expect(checkDossierVerification("ready", "verified", "").ok).toBe(false);
  });

  it("enforces jury composition rules", () => {
    const jury = [
      { userId: "t1", role: "president" as const, isActive: true, isStudent: false },
      { userId: "t2", role: "supervisor" as const, isActive: true, isStudent: false },
      { userId: "t3", role: "examiner" as const, isActive: true, isStudent: false },
    ];
    expect(checkJuryComposition(jury, "t2")).toEqual({ ok: true });
    expect(checkJuryComposition(jury.slice(0, 2), "t2").ok).toBe(false);
    expect(
      checkJuryComposition([...jury, { ...jury[2]!, userId: "t4" }], "t2").ok,
    ).toBe(true);
    expect(
      checkJuryComposition(
        jury.map((m, i) => (i === 0 ? { ...m, isStudent: true } : m)),
        "t2",
      ).ok,
    ).toBe(false);
    expect(
      checkJuryComposition(
        jury.map((m, i) => (i === 1 ? { ...m, userId: "t9" } : m)),
        "t2",
      ).ok,
    ).toBe(false);
    expect(
      checkJuryComposition(
        jury.map((m) => (m.role === "president" ? { ...m, role: "examiner" as const } : m)),
        "t2",
      ).ok,
    ).toBe(false);
    expect(
      checkJuryComposition(
        jury.map((m, i) => (i === 2 ? { ...m, userId: "t1" } : m)),
        "t2",
      ).ok,
    ).toBe(false);
  });

  it("checks schedule slot constraints", () => {
    const now = Date.parse("2099-01-01T00:00:00.000Z");
    expect(checkScheduleSlot(BASE_SLOT.startMs, 60, "Salle A", now)).toEqual({ ok: true });
    expect(checkScheduleSlot(now - 1000, 60, "Salle A", now).ok).toBe(false);
    expect(checkScheduleSlot(BASE_SLOT.startMs, 10, "Salle A", now).ok).toBe(false);
    expect(checkScheduleSlot(BASE_SLOT.startMs, 60, "   ", now).ok).toBe(false);
  });

  it("validates evaluation submissions and publication readiness", () => {
    expect(checkEvaluationSubmission("scheduled", 14.5, "Bon travail.")).toEqual({
      ok: true,
    });
    expect(checkEvaluationSubmission("scheduled", 21, "Bon travail.").ok).toBe(false);
    expect(checkEvaluationSubmission("scheduled", 14, "  ").ok).toBe(false);
    expect(checkEvaluationSubmission("ready", 14, "Bon travail.").ok).toBe(false);
    expect(checkPublication("scheduled", 3, 3, "Jury favorable.")).toEqual({ ok: true });
    expect(checkPublication("scheduled", 2, 3, "Jury favorable.").ok).toBe(false);
    expect(checkPublication("published", 3, 3, "Jury favorable.").ok).toBe(false);
    expect(checkPublication("scheduled", 3, 3, "  ").ok).toBe(false);
  });

  it("computes average score and admission threshold at 10/20", () => {
    expect(computeGraduationResult([12, 14, 16], "Admis à l'unanimité.")).toEqual({
      ok: true,
      data: { averageScore: 14, result: "admitted" },
    });
    expect(computeGraduationResult([8, 9, 12], "Résultat insuffisant.")).toEqual({
      ok: true,
      data: { averageScore: 9.67, result: "rejected" },
    });
    expect(computeGraduationResult([10, 10], "Admis.")).toEqual({
      ok: true,
      data: { averageScore: 10, result: "admitted" },
    });
    expect(computeGraduationResult([], "Admis.").ok).toBe(false);
    expect(computeGraduationResult([12], "  ").ok).toBe(false);
  });
});
