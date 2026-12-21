import {
  EMPTY_CATALOG_FILTERS,
  type SubjectCatalogFilters,
  type SubjectStatus,
} from "./subject.constants";

/**
 * Module 2 — pure business rules for subject proposals.
 *
 * Kept free of DB/server imports so both client UI (live filtering) and
 * server functions/tests use the exact same rules.
 */

/** Split a free-text keywords field into a clean, de-duplicated list. */
export function normalizeKeywords(input: string): string[] {
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const raw of input.split(/[,\n;]+/)) {
    const keyword = raw.trim().replace(/\s+/g, " ");
    if (!keyword) continue;
    const key = keyword.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    keywords.push(keyword);
  }
  return keywords;
}

/** Canonical storage format for the keywords column ("a, b, c"). */
export function formatKeywords(input: string): string {
  return normalizeKeywords(input).join(", ");
}

export interface VisibilitySnapshot {
  status: SubjectStatus;
  published: boolean;
  availablePlaces: number;
}

/**
 * A subject is visible in the public student catalogue only when it has been
 * accepted by the manager, explicitly published, and still has places.
 */
export function isPubliclyVisible(subject: VisibilitySnapshot): boolean {
  return (
    subject.status === "accepted" &&
    subject.published &&
    subject.availablePlaces > 0
  );
}

/**
 * Reset applied whenever the owner edits a proposal: the updated information
 * must be validated again, and the previous publication/decision is cleared.
 */
export function validationResetPatch() {
  return {
    status: "pending" as const,
    published: false,
    validatedBy: null,
    validatedAt: null,
    decisionComment: null,
    publishedAt: null,
  };
}

/** Only a pending proposal can be accepted or rejected. */
export function canValidateProposal(status: SubjectStatus): boolean {
  return status === "pending";
}

/** Only an accepted (and not rejected) proposal is eligible for publication. */
export function canPublishProposal(status: SubjectStatus): boolean {
  return status === "accepted";
}

export function emptyCatalogFilters(): SubjectCatalogFilters {
  return { ...EMPTY_CATALOG_FILTERS };
}

export function hasActiveFilters(filters: SubjectCatalogFilters): boolean {
  return (
    filters.q.trim() !== "" ||
    filters.specialization.trim() !== "" ||
    filters.domain.trim() !== "" ||
    filters.supervisor.trim() !== ""
  );
}

export interface CatalogFilterable {
  title: string;
  description: string;
  keywords: string[];
  domain: string;
  specialization: string;
  supervisorName: string;
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Apply the student catalogue search/filters. Search terms are ANDed and
 * matched case-insensitively against the title, keywords and description.
 * Domain, specialization and supervisor filters are exact (case-insensitive)
 * matches on the values selected from the catalogue options.
 */
export function filterCatalog<T extends CatalogFilterable>(
  subjects: readonly T[],
  filters: SubjectCatalogFilters,
): T[] {
  const terms = filters.q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return subjects.filter((subject) => {
    if (
      filters.specialization.trim() !== "" &&
      !sameText(subject.specialization, filters.specialization)
    ) {
      return false;
    }
    if (
      filters.domain.trim() !== "" &&
      !sameText(subject.domain, filters.domain)
    ) {
      return false;
    }
    if (
      filters.supervisor.trim() !== "" &&
      !sameText(subject.supervisorName, filters.supervisor)
    ) {
      return false;
    }
    if (terms.length > 0) {
      const haystack = `${subject.title} ${subject.keywords.join(" ")} ${
        subject.description
      }`.toLowerCase();
      if (!terms.every((term) => haystack.includes(term))) return false;
    }
    return true;
  });
}

function uniqueSorted(values: readonly string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean))).sort(
    (a, b) => a.localeCompare(b, "fr"),
  );
}

/** Distinct filter options for the catalogue dropdowns. */
export function catalogFilterOptions(
  subjects: readonly {
    domain: string;
    specialization: string;
    supervisorName: string;
  }[],
): { domains: string[]; specializations: string[]; supervisors: string[] } {
  return {
    domains: uniqueSorted(subjects.map((s) => s.domain)),
    specializations: uniqueSorted(subjects.map((s) => s.specialization)),
    supervisors: uniqueSorted(subjects.map((s) => s.supervisorName)),
  };
}
