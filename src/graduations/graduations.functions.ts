import { createServerFn } from "@tanstack/react-start";
import type {
  DownloadableDocumentDTO,
} from "~/projects/project.constants";
import type {
  GraduationDetailDTO,
  GraduationMutationResult,
  GraduationSummaryDTO,
} from "./graduation.constants";
import {
  downloadGraduationDocumentSchema,
  graduationIdSchema,
  publishGraduationResultsSchema,
  scheduleGraduationSchema,
  submitEvaluationSchema,
  submitFinalDossierSchema,
  unscheduleGraduationSchema,
  verifyDossierSchema,
} from "./graduations.schemas";

/**
 * Module 5 — server functions for graduation dossiers.
 *
 * Every endpoint resolves the session user on the server and re-checks RBAC
 * + graduation ownership inside the service layer.
 */

async function requireActor() {
  const { getSessionUser } = await import("~/auth/session.server");
  return getSessionUser();
}

async function database() {
  const { db } = await import("~/db/client");
  return db;
}

export const listGraduationsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<GraduationSummaryDTO[]> => {
    const { listGraduations } = await import("./graduations.service.server");
    return listGraduations(await database(), await requireActor());
  },
);

export const getGraduationFn = createServerFn({ method: "GET" })
  .validator(graduationIdSchema)
  .handler(async ({ data }): Promise<GraduationDetailDTO> => {
    const { getGraduationDetail } = await import("./graduations.service.server");
    return getGraduationDetail(await database(), await requireActor(), data);
  });

export const submitFinalDossierFn = createServerFn({ method: "POST" })
  .validator(submitFinalDossierSchema)
  .handler(
    async ({ data }): Promise<GraduationMutationResult<GraduationDetailDTO>> => {
      const { submitFinalDossier } = await import("./graduations.service.server");
      return submitFinalDossier(await database(), await requireActor(), data);
    },
  );

export const verifyDossierFn = createServerFn({ method: "POST" })
  .validator(verifyDossierSchema)
  .handler(
    async ({ data }): Promise<GraduationMutationResult<GraduationDetailDTO>> => {
      const { verifyDossier } = await import("./graduations.service.server");
      return verifyDossier(await database(), await requireActor(), data);
    },
  );

export const scheduleGraduationFn = createServerFn({ method: "POST" })
  .validator(scheduleGraduationSchema)
  .handler(
    async ({ data }): Promise<GraduationMutationResult<GraduationDetailDTO>> => {
      const { scheduleGraduation } = await import(
        "./graduations.service.server"
      );
      return scheduleGraduation(await database(), await requireActor(), data);
    },
  );

export const unscheduleGraduationFn = createServerFn({ method: "POST" })
  .validator(unscheduleGraduationSchema)
  .handler(
    async ({ data }): Promise<GraduationMutationResult<GraduationDetailDTO>> => {
      const { unscheduleGraduation } = await import(
        "./graduations.service.server"
      );
      return unscheduleGraduation(await database(), await requireActor(), data);
    },
  );

export const submitEvaluationFn = createServerFn({ method: "POST" })
  .validator(submitEvaluationSchema)
  .handler(
    async ({ data }): Promise<GraduationMutationResult<GraduationDetailDTO>> => {
      const { submitEvaluation } = await import(
        "./graduations.service.server"
      );
      return submitEvaluation(await database(), await requireActor(), data);
    },
  );

export const publishGraduationResultsFn = createServerFn({ method: "POST" })
  .validator(publishGraduationResultsSchema)
  .handler(
    async ({ data }): Promise<GraduationMutationResult<GraduationDetailDTO>> => {
      const { publishGraduationResults } = await import(
        "./graduations.service.server"
      );
      return publishGraduationResults(await database(), await requireActor(), data);
    },
  );

export const downloadGraduationDocumentFn = createServerFn({ method: "GET" })
  .validator(downloadGraduationDocumentSchema)
  .handler(async ({ data }): Promise<DownloadableDocumentDTO | null> => {
    const { downloadGraduationDocument } = await import(
      "./graduations.service.server"
    );
    return downloadGraduationDocument(
      await database(),
      await requireActor(),
      data,
    );
  });
