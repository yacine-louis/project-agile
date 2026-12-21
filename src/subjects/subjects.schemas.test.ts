import { describe, expect, it } from "vitest";
import * as v from "valibot";
import {
  catalogFiltersSchema,
  createSubjectSchema,
  publishSubjectSchema,
  updateSubjectSchema,
  validateSubjectSchema,
} from "./subjects.schemas";

/** Module 2 — subject proposal validation schemas. */
const validCreate = {
  title: "Plateforme de gestion des PFE",
  description: "Concevoir une plateforme web pour gérer les projets de fin d'études.",
  domain: "Informatique",
  specialization: "Génie logiciel",
  keywords: "web, gestion, pfe",
  supervisorName: "Karim Enseignant",
  supervisionInfo: "Réunions hebdomadaires et suivi continu.",
  availablePlaces: 2,
};

describe("createSubjectSchema", () => {
  it("accepts a complete proposal and defaults optional keywords to empty", () => {
    const result = v.safeParse(createSubjectSchema, validCreate);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output.title).toBe("Plateforme de gestion des PFE");
      expect(result.output.availablePlaces).toBe(2);
    }

    const { keywords: _ignored, ...withoutKeywords } = validCreate;
    const minimal = v.safeParse(createSubjectSchema, withoutKeywords);
    expect(minimal.success).toBe(true);
    if (minimal.success) expect(minimal.output.keywords).toBe("");
  });

  it("trims text fields", () => {
    const result = v.safeParse(createSubjectSchema, {
      ...validCreate,
      title: "  Sujet  ",
      domain: "  Informatique  ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output.title).toBe("Sujet");
      expect(result.output.domain).toBe("Informatique");
    }
  });

  it("rejects missing or blank required fields (title, description, domain, specialization, supervision info, places)", () => {
    for (const field of [
      "title",
      "description",
      "domain",
      "specialization",
      "supervisorName",
      "supervisionInfo",
    ] as const) {
      expect(
        v.safeParse(createSubjectSchema, { ...validCreate, [field]: "   " }).success,
        field,
      ).toBe(false);
      const missing: Record<string, unknown> = { ...validCreate };
      delete missing[field];
      expect(v.safeParse(createSubjectSchema, missing).success, `missing ${field}`).toBe(false);
    }
    const { availablePlaces: _ignored, ...noPlaces } = validCreate;
    expect(v.safeParse(createSubjectSchema, noPlaces).success).toBe(false);
  });

  it("requires available places to be an integer between 1 and 20", () => {
    for (const availablePlaces of [0, -1, 1.5, 21]) {
      expect(
        v.safeParse(createSubjectSchema, { ...validCreate, availablePlaces }).success,
        String(availablePlaces),
      ).toBe(false);
    }
    for (const availablePlaces of [1, 20]) {
      expect(
        v.safeParse(createSubjectSchema, { ...validCreate, availablePlaces }).success,
        String(availablePlaces),
      ).toBe(true);
    }
  });

  it("rejects overlong fields", () => {
    expect(
      v.safeParse(createSubjectSchema, { ...validCreate, title: "x".repeat(151) }).success,
    ).toBe(false);
    expect(
      v.safeParse(createSubjectSchema, { ...validCreate, description: "x".repeat(3001) })
        .success,
    ).toBe(false);
    expect(
      v.safeParse(createSubjectSchema, { ...validCreate, keywords: "x".repeat(301) }).success,
    ).toBe(false);
  });

  it("rejects smuggled server-managed fields (status, published, proposedBy, validatedBy)", () => {
    for (const extra of [
      { status: "accepted" },
      { published: true },
      { proposedBy: "someone-else" },
      { validatedBy: "manager1" },
      { validatedAt: new Date() },
    ]) {
      expect(
        v.safeParse(createSubjectSchema, { ...validCreate, ...extra }).success,
        JSON.stringify(extra),
      ).toBe(false);
    }
  });
});

describe("updateSubjectSchema", () => {
  it("requires an id and the same strict content fields", () => {
    expect(v.safeParse(updateSubjectSchema, validCreate).success).toBe(false);
    expect(
      v.safeParse(updateSubjectSchema, { id: "subject-1", ...validCreate }).success,
    ).toBe(true);
    expect(
      v.safeParse(updateSubjectSchema, { id: "  ", ...validCreate }).success,
    ).toBe(false);
  });

  it("rejects attempts to change validation status or publication through an update", () => {
    for (const extra of [
      { status: "accepted" },
      { published: true },
      { validatedBy: "manager1" },
      { publishedAt: new Date() },
    ]) {
      expect(
        v.safeParse(updateSubjectSchema, {
          id: "subject-1",
          ...validCreate,
          ...extra,
        }).success,
        JSON.stringify(extra),
      ).toBe(false);
    }
  });

  it("still requires every editable field to be complete", () => {
    expect(
      v.safeParse(updateSubjectSchema, {
        id: "subject-1",
        ...validCreate,
        description: "",
      }).success,
    ).toBe(false);
  });
});

describe("validateSubjectSchema", () => {
  const base = { id: "subject-1", decision: "accepted" as const };

  it("accepts accepted/rejected decisions with an optional defaulted comment", () => {
    const accepted = v.safeParse(validateSubjectSchema, base);
    expect(accepted.success).toBe(true);
    if (accepted.success) expect(accepted.output.comment).toBe("");
    expect(
      v.safeParse(validateSubjectSchema, {
        id: "subject-1",
        decision: "rejected",
        comment: "  Hors périmètre  ",
      }),
    ).toMatchObject({ success: true, output: { comment: "Hors périmètre" } });
  });

  it("rejects pending/unknown decisions, missing id and overlong comments", () => {
    expect(
      v.safeParse(validateSubjectSchema, { id: "subject-1", decision: "pending" }).success,
    ).toBe(false);
    expect(
      v.safeParse(validateSubjectSchema, { decision: "accepted" }).success,
    ).toBe(false);
    expect(
      v.safeParse(validateSubjectSchema, { ...base, comment: "x".repeat(501) }).success,
    ).toBe(false);
  });

  it("rejects smuggled fields such as status/published", () => {
    expect(
      v.safeParse(validateSubjectSchema, { ...base, status: "accepted" }).success,
    ).toBe(false);
    expect(
      v.safeParse(validateSubjectSchema, { ...base, published: true }).success,
    ).toBe(false);
  });
});

describe("publishSubjectSchema", () => {
  it("requires an id and a boolean published flag", () => {
    expect(v.safeParse(publishSubjectSchema, { id: "subject-1", published: true }).success).toBe(
      true,
    );
    expect(v.safeParse(publishSubjectSchema, { id: "subject-1", published: false }).success).toBe(
      true,
    );
    expect(v.safeParse(publishSubjectSchema, { id: "subject-1" }).success).toBe(false);
    expect(v.safeParse(publishSubjectSchema, { id: "", published: true }).success).toBe(false);
    expect(
      v.safeParse(publishSubjectSchema, {
        id: "subject-1",
        published: true,
        status: "accepted",
      }).success,
    ).toBe(false);
  });
});

describe("catalogFiltersSchema", () => {
  it("defaults all filters to empty strings and trims provided values", () => {
    const empty = v.safeParse(catalogFiltersSchema, {});
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.output).toEqual({
        q: "",
        specialization: "",
        domain: "",
        supervisor: "",
      });
    }
    const parsed = v.safeParse(catalogFiltersSchema, {
      q: "  web ",
      domain: " Informatique ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.output.q).toBe("web");
      expect(parsed.output.domain).toBe("Informatique");
      expect(parsed.output.specialization).toBe("");
    }
  });
});
