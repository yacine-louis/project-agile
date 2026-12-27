import { and, desc, eq, gt, inArray } from "drizzle-orm";
import {
  assertCanManageOwnSubject,
  assertPermission,
} from "~/auth/authorize.server";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import { subjects, users } from "~/db/schema";
import { notifyUsersSync } from "~/notifications/notifications.service.server";
import {
  SUBJECT_STATUS_LABELS,
  type PublishedCatalog,
  type PublishedSubjectDTO,
  type SubjectCatalogFilters,
  type SubjectMutationResult,
  type SubjectProposalDTO,
  type SubjectStatus,
} from "./subject.constants";
import {
  canPublishProposal,
  canValidateProposal,
  catalogFilterOptions,
  filterCatalog,
  formatKeywords,
  normalizeKeywords,
  validationResetPatch,
} from "./subjects.logic";
import type {
  CreateSubjectInput,
  PublishSubjectInput,
  UpdateSubjectInput,
  ValidateSubjectInput,
} from "./subjects.schemas";

/**
 * Module 2 — subject proposal data access + business rules.
 *
 * Every exported function enforces authorization itself via
 * `assertPermission` / `assertCanManageOwnSubject` so it is safe even when
 * called directly (tests, future callers). The server-function wrappers in
 * `subjects.functions.ts` additionally resolve the session user through
 * `requirePermission`.
 *
 * Functions take the DB handle as a parameter so tests can run them against
 * an in-memory SQLite database seeded from the real migrations.
 */

const proposalColumns = {
  id: subjects.id,
  title: subjects.title,
  description: subjects.description,
  domain: subjects.domain,
  specialization: subjects.specialization,
  keywords: subjects.keywords,
  supervisorName: subjects.supervisorName,
  supervisionInfo: subjects.supervisionInfo,
  availablePlaces: subjects.availablePlaces,
  status: subjects.status,
  published: subjects.published,
  proposedBy: subjects.proposedBy,
  validatedBy: subjects.validatedBy,
  validatedAt: subjects.validatedAt,
  decisionComment: subjects.decisionComment,
  publishedAt: subjects.publishedAt,
  createdAt: subjects.createdAt,
  updatedAt: subjects.updatedAt,
  proposerName: users.name,
  proposerEmail: users.email,
} as const;

interface ProposalRow {
  id: string;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string;
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: number;
  status: SubjectStatus;
  published: boolean;
  proposedBy: string;
  validatedBy: string | null;
  validatedAt: Date | null;
  decisionComment: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  proposerName: string;
  proposerEmail: string;
}

function toProposal(
  row: ProposalRow,
  validatorName: string | null,
): SubjectProposalDTO {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    domain: row.domain,
    specialization: row.specialization,
    keywords: normalizeKeywords(row.keywords),
    supervisorName: row.supervisorName,
    supervisionInfo: row.supervisionInfo,
    availablePlaces: row.availablePlaces,
    status: row.status,
    published: row.published,
    proposedBy: row.proposedBy,
    proposerName: row.proposerName,
    proposerEmail: row.proposerEmail,
    validatedBy: row.validatedBy,
    validatorName,
    validatedAt: row.validatedAt ? row.validatedAt.toISOString() : null,
    decisionComment: row.decisionComment,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveValidatorNames(
  db: DB,
  rows: readonly ProposalRow[],
): Promise<Map<string, string>> {
  const ids = Array.from(
    new Set(
      rows
        .map((row) => row.validatedBy)
        .filter((id): id is string => id !== null),
    ),
  );
  if (ids.length === 0) return new Map();
  const validators = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, ids));
  return new Map(validators.map((v) => [v.id, v.name]));
}

async function mapProposals(
  db: DB,
  rows: readonly ProposalRow[],
): Promise<SubjectProposalDTO[]> {
  const names = await resolveValidatorNames(db, rows);
  return rows.map((row) =>
    toProposal(row, row.validatedBy ? (names.get(row.validatedBy) ?? null) : null),
  );
}

async function fetchProposalById(
  db: DB,
  id: string,
): Promise<SubjectProposalDTO | null> {
  const rows = await db
    .select(proposalColumns)
    .from(subjects)
    .innerJoin(users, eq(subjects.proposedBy, users.id))
    .where(eq(subjects.id, id))
    .limit(1);
  if (!rows[0]) return null;
  const [proposal] = await mapProposals(db, rows);
  return proposal;
}

/** US1 — a teacher/supervisor submits a new proposal (always pending). */
export async function createSubject(
  db: DB,
  actor: PublicUser | null,
  input: CreateSubjectInput,
): Promise<SubjectMutationResult> {
  const user = assertPermission(actor, "subjects:create");
  const now = new Date();
  const [inserted] = await db
    .insert(subjects)
    .values({
      title: input.title,
      description: input.description,
      domain: input.domain,
      specialization: input.specialization,
      keywords: formatKeywords(input.keywords),
      supervisorName: input.supervisorName,
      supervisionInfo: input.supervisionInfo,
      availablePlaces: input.availablePlaces,
      status: "pending",
      published: false,
      proposedBy: user.id,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: subjects.id });
  const proposal = await fetchProposalById(db, inserted.id);
  if (!proposal) throw new Error("Proposition introuvable après création.");
  return { ok: true, subject: proposal };
}

/** US2 — a teacher/supervisor consults only their own proposals. */
export async function listOwnSubjects(
  db: DB,
  actor: PublicUser | null,
): Promise<SubjectProposalDTO[]> {
  const user = assertPermission(actor, "subjects:updateOwn");
  const rows = await db
    .select(proposalColumns)
    .from(subjects)
    .innerJoin(users, eq(subjects.proposedBy, users.id))
    .where(eq(subjects.proposedBy, user.id))
    .orderBy(desc(subjects.updatedAt));
  return mapProposals(db, rows);
}

/**
 * US2 — the owner updates permitted fields. The proposal always goes back to
 * `pending` and is unpublished so the manager validates the new content.
 * Another teacher (or any role without ownership) → 403 ForbiddenError.
 */
export async function updateOwnSubject(
  db: DB,
  actor: PublicUser | null,
  input: UpdateSubjectInput,
): Promise<SubjectMutationResult> {
  const user = assertPermission(actor, "subjects:updateOwn");
  const existing = await db
    .select({ id: subjects.id, proposedBy: subjects.proposedBy })
    .from(subjects)
    .where(eq(subjects.id, input.id))
    .limit(1);
  if (!existing[0]) return { ok: false, error: "Proposition introuvable." };
  assertCanManageOwnSubject(user, existing[0].proposedBy);

  const now = new Date();
  await db
    .update(subjects)
    .set({
      title: input.title,
      description: input.description,
      domain: input.domain,
      specialization: input.specialization,
      keywords: formatKeywords(input.keywords),
      supervisorName: input.supervisorName,
      supervisionInfo: input.supervisionInfo,
      availablePlaces: input.availablePlaces,
      ...validationResetPatch(),
      updatedAt: now,
    })
    .where(eq(subjects.id, input.id))
    .returning({ id: subjects.id });

  const proposal = await fetchProposalById(db, input.id);
  if (!proposal) return { ok: false, error: "Proposition introuvable." };
  return { ok: true, subject: proposal };
}

/** US3 — the PFE manager consults every submitted proposal. */
export async function listSubmittedSubjects(
  db: DB,
  actor: PublicUser | null,
): Promise<SubjectProposalDTO[]> {
  assertPermission(actor, "subjects:validate");
  const rows = await db
    .select(proposalColumns)
    .from(subjects)
    .innerJoin(users, eq(subjects.proposedBy, users.id))
    .orderBy(desc(subjects.createdAt));
  return mapProposals(db, rows);
}

/**
 * US4 — the PFE manager accepts or rejects a pending proposal. The decision
 * (who, when, optional comment) is recorded. Accepting does not publish: the
 * proposal becomes eligible for publication via `setSubjectPublished`.
 * Rejecting guarantees the proposal is not published.
 */
export async function validateSubject(
  db: DB,
  actor: PublicUser | null,
  input: ValidateSubjectInput,
): Promise<SubjectMutationResult> {
  const user = assertPermission(actor, "subjects:validate");
  const existing = await db
    .select({
      id: subjects.id,
      title: subjects.title,
      status: subjects.status,
      proposedBy: subjects.proposedBy,
    })
    .from(subjects)
    .where(eq(subjects.id, input.id))
    .limit(1);
  if (!existing[0]) return { ok: false, error: "Proposition introuvable." };
  if (!canValidateProposal(existing[0].status)) {
    return {
      ok: false,
      error: `Cette proposition a déjà été traitée (statut : ${
        SUBJECT_STATUS_LABELS[existing[0].status]
      }).`,
    };
  }

  const now = new Date();
  const comment = input.comment.trim() === "" ? null : input.comment.trim();
  const updated = await db
    .update(subjects)
    .set({
      status: input.decision,
      validatedBy: user.id,
      validatedAt: now,
      decisionComment: comment,
      published: false,
      publishedAt: null,
      updatedAt: now,
    })
    .where(
      and(eq(subjects.id, input.id), eq(subjects.status, "pending")),
    )
    .returning({ id: subjects.id });
  if (!updated[0]) {
    return { ok: false, error: "Cette proposition a déjà été traitée." };
  }

  const accepted = input.decision === "accepted";
  notifyUsersSync(
    db,
    [existing[0].proposedBy],
    {
      type: accepted ? "subject_validated" : "subject_rejected",
      title: `${accepted ? "Sujet accepté" : "Sujet rejeté"} : ${existing[0].title}`,
      body: accepted
        ? `Votre proposition de sujet « ${existing[0].title} » a été acceptée${
            comment ? ` (commentaire : ${comment})` : ""
          }.`
        : `Votre proposition de sujet « ${existing[0].title} » a été rejetée${
            comment ? ` (motif : ${comment})` : ""
          }.`,
      link: "/dashboard/my-subjects",
    },
    now,
  );

  const proposal = await fetchProposalById(db, input.id);
  if (!proposal) return { ok: false, error: "Proposition introuvable." };
  return { ok: true, subject: proposal };
}

/**
 * US4/US5 — the PFE manager publishes an accepted proposal to the student
 * catalogue, or withdraws it. Pending/rejected proposals cannot be published.
 */
export async function setSubjectPublished(
  db: DB,
  actor: PublicUser | null,
  input: PublishSubjectInput,
): Promise<SubjectMutationResult> {
  assertPermission(actor, "subjects:publish");
  const existing = await db
    .select({
      id: subjects.id,
      status: subjects.status,
      publishedAt: subjects.publishedAt,
    })
    .from(subjects)
    .where(eq(subjects.id, input.id))
    .limit(1);
  if (!existing[0]) return { ok: false, error: "Proposition introuvable." };

  const now = new Date();
  if (input.published) {
    if (!canPublishProposal(existing[0].status)) {
      return {
        ok: false,
        error:
          "Seule une proposition acceptée peut être publiée au catalogue.",
      };
    }
    const updated = await db
      .update(subjects)
      .set({
        published: true,
        publishedAt: existing[0].publishedAt ?? now,
        updatedAt: now,
      })
      .where(
        and(eq(subjects.id, input.id), eq(subjects.status, "accepted")),
      )
      .returning({ id: subjects.id });
    if (!updated[0]) {
      return {
        ok: false,
        error:
          "Seule une proposition acceptée peut être publiée au catalogue.",
      };
    }
  } else {
    await db
      .update(subjects)
      .set({ published: false, publishedAt: null, updatedAt: now })
      .where(eq(subjects.id, input.id))
      .returning({ id: subjects.id });
  }

  const proposal = await fetchProposalById(db, input.id);
  if (!proposal) return { ok: false, error: "Proposition introuvable." };
  return { ok: true, subject: proposal };
}

function toPublishedSubject(row: {
  id: string;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string;
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: number;
  publishedAt: Date | null;
  createdAt: Date;
}): PublishedSubjectDTO {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    domain: row.domain,
    specialization: row.specialization,
    keywords: normalizeKeywords(row.keywords),
    supervisorName: row.supervisorName,
    supervisionInfo: row.supervisionInfo,
    availablePlaces: row.availablePlaces,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * US5/US6 — the student catalogue: only accepted, published proposals with
 * available places are ever queried. Filters are applied with the shared
 * pure `filterCatalog` rule; filter options are derived from all visible
 * subjects so dropdown choices stay stable while filtering.
 */
export async function listPublishedSubjects(
  db: DB,
  actor: PublicUser | null,
  filters: SubjectCatalogFilters = {
    q: "",
    specialization: "",
    domain: "",
    supervisor: "",
  },
): Promise<PublishedCatalog> {
  assertPermission(actor, "subjects:readCatalog");
  const rows = await db
    .select({
      id: subjects.id,
      title: subjects.title,
      description: subjects.description,
      domain: subjects.domain,
      specialization: subjects.specialization,
      keywords: subjects.keywords,
      supervisorName: subjects.supervisorName,
      supervisionInfo: subjects.supervisionInfo,
      availablePlaces: subjects.availablePlaces,
      publishedAt: subjects.publishedAt,
      createdAt: subjects.createdAt,
    })
    .from(subjects)
    .where(
      and(
        eq(subjects.status, "accepted"),
        eq(subjects.published, true),
        gt(subjects.availablePlaces, 0),
      ),
    )
    .orderBy(desc(subjects.publishedAt), desc(subjects.createdAt));

  const visible = rows.map(toPublishedSubject);
  const options = catalogFilterOptions(visible);
  return {
    subjects: filterCatalog(visible, filters),
    ...options,
  };
}
