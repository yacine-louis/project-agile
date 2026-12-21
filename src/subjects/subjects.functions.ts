import { createServerFn } from "@tanstack/react-start";
import type {
  PublishedCatalog,
  SubjectMutationResult,
  SubjectProposalDTO,
} from "./subject.constants";
import {
  createSubjectSchema,
  publishSubjectSchema,
  updateSubjectSchema,
  validateSubjectSchema,
} from "./subjects.schemas";

/**
 * Module 2 — server functions for PFE subject proposals.
 *
 * Each endpoint resolves the session user and re-checks the required RBAC
 * permission server-side, then delegates to the service layer (which also
 * enforces ownership/transition rules). Hiding UI buttons is never the
 * enforcement point.
 */

async function requireActor(
  permission:
    | "subjects:create"
    | "subjects:updateOwn"
    | "subjects:validate"
    | "subjects:publish"
    | "subjects:readCatalog",
) {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission(permission);
}

/** US1 — create a pending subject proposal. */
export const createSubjectFn = createServerFn({ method: "POST" })
  .validator(createSubjectSchema)
  .handler(async ({ data }): Promise<SubjectMutationResult> => {
    const actor = await requireActor("subjects:create");
    const { db } = await import("~/db/client");
    const { createSubject } = await import("./subjects.service.server");
    return createSubject(db, actor, data);
  });

/** US2 — list the connected teacher/supervisor's own proposals. */
export const listOwnSubjectsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<SubjectProposalDTO[]> => {
    const actor = await requireActor("subjects:updateOwn");
    const { db } = await import("~/db/client");
    const { listOwnSubjects } = await import("./subjects.service.server");
    return listOwnSubjects(db, actor);
  },
);

/**
 * US2 — update one of the connected teacher/supervisor's own proposals.
 * Non-owners get 403; every edit resets the validation status to pending.
 */
export const updateOwnSubjectFn = createServerFn({ method: "POST" })
  .validator(updateSubjectSchema)
  .handler(async ({ data }): Promise<SubjectMutationResult> => {
    const actor = await requireActor("subjects:updateOwn");
    const { db } = await import("~/db/client");
    const { updateOwnSubject } = await import("./subjects.service.server");
    return updateOwnSubject(db, actor, data);
  });

/** US3 — PFE manager lists every submitted proposal with full details. */
export const listSubmittedSubjectsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<SubjectProposalDTO[]> => {
    const actor = await requireActor("subjects:validate");
    const { db } = await import("~/db/client");
    const { listSubmittedSubjects } = await import("./subjects.service.server");
    return listSubmittedSubjects(db, actor);
  },
);

/** US4 — PFE manager accepts or rejects a pending proposal. */
export const validateSubjectFn = createServerFn({ method: "POST" })
  .validator(validateSubjectSchema)
  .handler(async ({ data }): Promise<SubjectMutationResult> => {
    const actor = await requireActor("subjects:validate");
    const { db } = await import("~/db/client");
    const { validateSubject } = await import("./subjects.service.server");
    return validateSubject(db, actor, data);
  });

/** US4/US5 — PFE manager publishes/unpublishes an accepted proposal. */
export const setSubjectPublishedFn = createServerFn({ method: "POST" })
  .validator(publishSubjectSchema)
  .handler(async ({ data }): Promise<SubjectMutationResult> => {
    const actor = await requireActor("subjects:publish");
    const { db } = await import("~/db/client");
    const { setSubjectPublished } = await import("./subjects.service.server");
    return setSubjectPublished(db, actor, data);
  });

/**
 * US5/US6 — published student catalogue (accepted + published + available).
 * Filtering is also available client-side via the shared pure logic.
 */
export const listPublishedSubjectsFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<PublishedCatalog> => {
  const actor = await requireActor("subjects:readCatalog");
  const { db } = await import("~/db/client");
  const { listPublishedSubjects } = await import("./subjects.service.server");
  const { EMPTY_CATALOG_FILTERS } = await import("./subject.constants");
  return listPublishedSubjects(db, actor, EMPTY_CATALOG_FILTERS);
});
