import { createServerFn } from "@tanstack/react-start";
import type {
  ApplicationDTO,
  ApplicationMutationResult,
} from "./application.constants";
import {
  applyToSubjectSchema,
  reviewApplicationSchema,
} from "./applications.schemas";

/**
 * Module 3 — server functions for candidatures (US9/US10).
 *
 * Each endpoint resolves the session user and re-checks the required RBAC
 * permission server-side, then delegates to the service layer (which also
 * enforces team ownership / subject ownership rules).
 */

async function requireActor(
  permission: "applications:create" | "applications:readOwn",
) {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission(permission);
}

/**
 * Review endpoints accept two roles with different permissions:
 * the PFE manager (`assignments:manage`) and teachers/supervisors
 * (`applications:reviewOwnSubject`, limited to their own subjects by the
 * service layer). No single permission covers both, so this guard accepts
 * either one — it never weakens the check.
 */
async function requireReviewer() {
  const { getSessionUser } = await import("~/auth/session.server");
  const { ForbiddenError, UnauthorizedError } = await import(
    "~/auth/authorize.server"
  );
  const { hasPermission } = await import("~/auth/permissions");
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  if (
    !hasPermission(user.role, "assignments:manage") &&
    !hasPermission(user.role, "applications:reviewOwnSubject")
  ) {
    throw new ForbiddenError(
      "Accès refusé : vous n'êtes pas autorisé à examiner des candidatures.",
    );
  }
  return user;
}

/** US9 — a team member applies to a published subject. */
export const submitApplicationFn = createServerFn({ method: "POST" })
  .validator(applyToSubjectSchema)
  .handler(async ({ data }): Promise<ApplicationMutationResult> => {
    const actor = await requireActor("applications:create");
    const { db } = await import("~/db/client");
    const { submitApplication } = await import("./applications.service.server");
    return submitApplication(db, actor, data);
  });

/** US10 — the student tracks their own team's applications. */
export const listOwnApplicationsFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<ApplicationDTO[]> => {
  const actor = await requireActor("applications:readOwn");
  const { db } = await import("~/db/client");
  const { listOwnApplications } = await import("./applications.service.server");
  return listOwnApplications(db, actor);
});

/**
 * US11 — applications to review. The PFE manager sees every application;
 * a teacher/supervisor only sees applications to their own subjects.
 */
export const listApplicationsForReviewFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<ApplicationDTO[]> => {
  const actor = await requireReviewer();
  const { db } = await import("~/db/client");
  const { listApplicationsForReview } = await import(
    "./applications.service.server"
  );
  return listApplicationsForReview(db, actor);
});

/** US11 — accept (allocates the subject) or reject a pending application. */
export const reviewApplicationFn = createServerFn({ method: "POST" })
  .validator(reviewApplicationSchema)
  .handler(async ({ data }): Promise<ApplicationMutationResult> => {
    const actor = await requireReviewer();
    const { db } = await import("~/db/client");
    const { reviewApplication } = await import("./applications.service.server");
    return reviewApplication(db, actor, data);
  });
