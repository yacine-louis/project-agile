/**
 * Module 2 — Gestion des sujets de PFE (client-safe constants & DTOs).
 *
 * Pure types/constants shared by server functions, routes and components.
 * No server/db imports here so it is safe to bundle into the client.
 */

export const SUBJECT_STATUSES = ["pending", "accepted", "rejected"] as const;

export type SubjectStatus = (typeof SUBJECT_STATUSES)[number];

export const SUBJECT_STATUS_LABELS: Record<SubjectStatus, string> = {
  pending: "En attente",
  accepted: "Accepté",
  rejected: "Rejeté",
};

export const SUBJECT_LIMITS = {
  titleMax: 150,
  descriptionMax: 3000,
  domainMax: 100,
  specializationMax: 100,
  keywordsMax: 300,
  supervisorNameMax: 100,
  supervisionInfoMax: 1000,
  placesMin: 1,
  placesMax: 20,
  commentMax: 500,
} as const;

/** Full proposal as consulted by its owner or by the PFE manager. */
export interface SubjectProposalDTO {
  id: string;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string[];
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: number;
  status: SubjectStatus;
  published: boolean;
  proposedBy: string;
  proposerName: string;
  proposerEmail: string;
  validatedBy: string | null;
  validatorName: string | null;
  validatedAt: string | null;
  decisionComment: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Public catalogue entry shown to students. Deliberately excludes the
 * proposer's account details and validation internals.
 */
export interface PublishedSubjectDTO {
  id: string;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string[];
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: number;
  publishedAt: string | null;
  createdAt: string;
}

export interface SubjectCatalogFilters {
  q: string;
  specialization: string;
  domain: string;
  supervisor: string;
}

export const EMPTY_CATALOG_FILTERS: SubjectCatalogFilters = {
  q: "",
  specialization: "",
  domain: "",
  supervisor: "",
};

export interface PublishedCatalog {
  subjects: PublishedSubjectDTO[];
  domains: string[];
  specializations: string[];
  supervisors: string[];
}

export type SubjectMutationResult =
  | { ok: true; subject: SubjectProposalDTO }
  | { ok: false; error: string };
