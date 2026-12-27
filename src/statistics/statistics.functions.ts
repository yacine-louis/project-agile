import { createServerFn } from "@tanstack/react-start";
import type { StatisticsDTO, ExportResultDTO } from "./statistics.constants";
import {
  exportDataSchema,
  statisticsFiltersSchema,
} from "./statistics.schemas";

/**
 * Module 6 — server functions for statistics and authorized exports.
 *
 * The session user is always resolved server-side; the service layer checks
 * `statistics:read` / `statistics:readSupervised` for statistics and
 * `exports:generate` for exports. No role or user id is accepted from the
 * client, so a caller cannot widen the scope of the data.
 */

async function requireStatisticsActor() {
  const { getSessionUser } = await import("~/auth/session.server");
  const { ForbiddenError, UnauthorizedError } = await import(
    "~/auth/authorize.server"
  );
  const { hasPermission } = await import("~/auth/permissions");
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  if (
    !hasPermission(user.role, "statistics:read") &&
    !hasPermission(user.role, "statistics:readSupervised")
  ) {
    throw new ForbiddenError(
      "Accès refusé : vous n'êtes pas autorisé à consulter les statistiques.",
    );
  }
  return user;
}

async function requireExportActor() {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission("exports:generate");
}

export const getStatisticsFn = createServerFn({ method: "GET" })
  .validator(statisticsFiltersSchema)
  .handler(async ({ data }): Promise<StatisticsDTO> => {
    const actor = await requireStatisticsActor();
    const { db } = await import("~/db/client");
    const { getStatistics } = await import("./statistics.service.server");
    return getStatistics(db, actor, data);
  });

export const exportDataFn = createServerFn({ method: "POST" })
  .validator(exportDataSchema)
  .handler(async ({ data }): Promise<ExportResultDTO> => {
    const actor = await requireExportActor();
    const { db } = await import("~/db/client");
    const { exportAuthorizedData } = await import("./statistics.service.server");
    return exportAuthorizedData(db, actor, data);
  });
