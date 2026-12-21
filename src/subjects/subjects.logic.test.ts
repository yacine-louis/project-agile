import { describe, expect, it } from "vitest";
import {
  EMPTY_CATALOG_FILTERS,
  type SubjectCatalogFilters,
} from "./subject.constants";
import {
  canPublishProposal,
  canValidateProposal,
  catalogFilterOptions,
  emptyCatalogFilters,
  filterCatalog,
  formatKeywords,
  hasActiveFilters,
  isPubliclyVisible,
  normalizeKeywords,
  validationResetPatch,
} from "./subjects.logic";

/** Module 2 — pure business rules for proposals and the student catalogue. */

const catalogItems = [
  {
    id: "a",
    title: "Plateforme web de gestion des PFE",
    description: "Application de suivi des projets de fin d'études.",
    keywords: ["web", "gestion", "pfe"],
    domain: "Informatique",
    specialization: "Génie logiciel",
    supervisorName: "Karim Enseignant",
  },
  {
    id: "b",
    title: "Assistant IA médical",
    description: "Aide au diagnostic par apprentissage automatique.",
    keywords: ["ia", "santé"],
    domain: "Santé",
    specialization: "Intelligence artificielle",
    supervisorName: "Sara Encadrante",
  },
  {
    id: "c",
    title: "Sécurisation des réseaux",
    description: "Audit et durcissement d'infrastructures réseau.",
    keywords: ["réseaux", "sécurité"],
    domain: "Informatique",
    specialization: "Cybersécurité",
    supervisorName: "Karim Enseignant",
  },
];

function withFilters(partial: Partial<SubjectCatalogFilters>): SubjectCatalogFilters {
  return { ...EMPTY_CATALOG_FILTERS, ...partial };
}

describe("keywords normalization", () => {
  it("splits, trims, normalizes spacing and removes duplicates case-insensitively", () => {
    expect(
      normalizeKeywords(" Web ,  gestion; PFE\nweb , , SQL  avancé "),
    ).toEqual(["Web", "gestion", "PFE", "SQL avancé"]);
    expect(formatKeywords("web,  gestion ,WEB, pfe")).toBe("web, gestion, pfe");
    expect(normalizeKeywords("   ")).toEqual([]);
  });
});

describe("isPubliclyVisible — US5", () => {
  it("is true only for accepted + published + available proposals", () => {
    expect(
      isPubliclyVisible({ status: "accepted", published: true, availablePlaces: 1 }),
    ).toBe(true);
    expect(
      isPubliclyVisible({ status: "pending", published: true, availablePlaces: 1 }),
    ).toBe(false);
    expect(
      isPubliclyVisible({ status: "rejected", published: true, availablePlaces: 1 }),
    ).toBe(false);
    expect(
      isPubliclyVisible({ status: "accepted", published: false, availablePlaces: 1 }),
    ).toBe(false);
    expect(
      isPubliclyVisible({ status: "accepted", published: true, availablePlaces: 0 }),
    ).toBe(false);
  });
});

describe("validation reset after edit — US2", () => {
  it("resets status to pending, unpublishes and clears the previous decision", () => {
    expect(validationResetPatch()).toEqual({
      status: "pending",
      published: false,
      validatedBy: null,
      validatedAt: null,
      decisionComment: null,
      publishedAt: null,
    });
  });
});

describe("status transition guards — US4", () => {
  it("only pending proposals can be validated", () => {
    expect(canValidateProposal("pending")).toBe(true);
    expect(canValidateProposal("accepted")).toBe(false);
    expect(canValidateProposal("rejected")).toBe(false);
  });

  it("only accepted proposals can be published", () => {
    expect(canPublishProposal("accepted")).toBe(true);
    expect(canPublishProposal("pending")).toBe(false);
    expect(canPublishProposal("rejected")).toBe(false);
  });
});

describe("filterCatalog — US6", () => {
  it("returns everything when no filter is active (reset state)", () => {
    expect(filterCatalog(catalogItems, emptyCatalogFilters())).toHaveLength(3);
    expect(hasActiveFilters(emptyCatalogFilters())).toBe(false);
  });

  it("searches by title or keywords, case-insensitively", () => {
    expect(filterCatalog(catalogItems, withFilters({ q: "web" })).map((s) => s.id)).toEqual([
      "a",
    ]);
    expect(filterCatalog(catalogItems, withFilters({ q: "SÉCURITÉ" })).map((s) => s.id)).toEqual([
      "c",
    ]);
    expect(filterCatalog(catalogItems, withFilters({ q: "assistant ia" })).map((s) => s.id)).toEqual(
      ["b"],
    );
    expect(filterCatalog(catalogItems, withFilters({ q: "inexistant" }))).toEqual([]);
  });

  it("filters by specialization, domain and supervisor", () => {
    expect(
      filterCatalog(catalogItems, withFilters({ specialization: "Génie logiciel" })).map(
        (s) => s.id,
      ),
    ).toEqual(["a"]);
    expect(
      filterCatalog(catalogItems, withFilters({ domain: "informatique" })).map((s) => s.id),
    ).toEqual(["a", "c"]);
    expect(
      filterCatalog(catalogItems, withFilters({ supervisor: "Sara Encadrante" })).map(
        (s) => s.id,
      ),
    ).toEqual(["b"]);
    expect(
      filterCatalog(catalogItems, withFilters({ specialization: "Cybersécurité" })).map(
        (s) => s.id,
      ),
    ).toEqual(["c"]);
  });

  it("combines search and filters", () => {
    expect(
      filterCatalog(
        catalogItems,
        withFilters({
          q: "réseaux",
          domain: "Informatique",
          supervisor: "Karim Enseignant",
        }),
      ).map((s) => s.id),
    ).toEqual(["c"]);
    expect(
      filterCatalog(catalogItems, withFilters({ domain: "Informatique", q: "santé" })),
    ).toEqual([]);
  });

  it("hasActiveFilters detects any filled criterion", () => {
    expect(hasActiveFilters(withFilters({ q: "web" }))).toBe(true);
    expect(hasActiveFilters(withFilters({ domain: "Informatique" }))).toBe(true);
    expect(hasActiveFilters(withFilters({ specialization: "Génie logiciel" }))).toBe(true);
    expect(hasActiveFilters(withFilters({ supervisor: "Karim Enseignant" }))).toBe(true);
  });

  it("builds sorted distinct filter options", () => {
    const options = catalogFilterOptions(catalogItems);
    expect(options.domains).toEqual(["Informatique", "Santé"]);
    expect(options.specializations).toEqual([
      "Cybersécurité",
      "Génie logiciel",
      "Intelligence artificielle",
    ]);
    expect(options.supervisors).toEqual(["Karim Enseignant", "Sara Encadrante"]);
  });
});
