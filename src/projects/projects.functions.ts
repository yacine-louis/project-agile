import { createServerFn } from "@tanstack/react-start";
import * as v from "valibot";
import {
  addressCommentSchema,
  completeMeetingSchema,
  createCommentSchema,
  createMilestoneSchema,
  decideMeetingSchema,
  deleteMilestoneSchema,
  documentIdSchema,
  projectIdSchema,
  requestMeetingSchema,
  reviewDocumentSchema,
  updateMilestoneSchema,
  updateMilestoneStatusSchema,
  uploadDocumentMetaSchema,
  type UploadDocumentMetaInput,
} from "./projects.schemas";
import type {
  DownloadableDocumentDTO,
  ProjectDetailDTO,
  ProjectDocumentDTO,
  ProjectMeetingDTO,
  ProjectCommentDTO,
  ProjectMutationResult,
  ProjectSummaryDTO,
  MilestoneDTO,
} from "./project.constants";

/**
 * Module 4 — server functions for PFE monitoring & supervision.
 *
 * Every endpoint resolves the session user on the server and re-checks RBAC
 * + project ownership inside the service layer. The document upload uses a
 * `FormData` POST validator (supported natively by TanStack Start) so binary
 * bytes travel as multipart/form-data with no new dependency.
 */

async function requireActor() {
  const { getSessionUser } = await import("~/auth/session.server");
  return getSessionUser();
}

async function database() {
  const { db } = await import("~/db/client");
  return db;
}

/** Parse a Valibot schema into a readable French error message. */
function parseOrThrow<TSchema extends v.GenericSchema>(
  schema: TSchema,
  input: unknown,
): v.InferOutput<TSchema> {
  const result = v.safeParse(schema, input);
  if (!result.success) {
    throw new Error(result.issues[0]?.message ?? "Données invalides.");
  }
  return result.output;
}

export const listProjectsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ProjectSummaryDTO[]> => {
    const { listProjects } = await import("./projects.service.server");
    return listProjects(await database(), await requireActor());
  },
);

export const getProjectFn = createServerFn({ method: "GET" })
  .validator(projectIdSchema)
  .handler(async ({ data }): Promise<ProjectDetailDTO> => {
    const { getProject } = await import("./projects.service.server");
    return getProject(await database(), await requireActor(), data);
  });

export const createMilestoneFn = createServerFn({ method: "POST" })
  .validator(createMilestoneSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<MilestoneDTO>> => {
    const { createMilestone } = await import("./projects.service.server");
    return createMilestone(await database(), await requireActor(), data);
  });

export const updateMilestoneFn = createServerFn({ method: "POST" })
  .validator(updateMilestoneSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<MilestoneDTO>> => {
    const { updateMilestone } = await import("./projects.service.server");
    return updateMilestone(await database(), await requireActor(), data);
  });

export const updateMilestoneStatusFn = createServerFn({ method: "POST" })
  .validator(updateMilestoneStatusSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<MilestoneDTO>> => {
    const { updateMilestoneStatus } = await import("./projects.service.server");
    return updateMilestoneStatus(await database(), await requireActor(), data);
  });

export const deleteMilestoneFn = createServerFn({ method: "POST" })
  .validator(deleteMilestoneSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<{ id: string }>> => {
    const { deleteMilestone } = await import("./projects.service.server");
    return deleteMilestone(await database(), await requireActor(), data);
  });

/**
 * Upload a new deliverable version. Call with `data: FormData` containing:
 * `projectId`, `deliverableType`, `title`, optional `milestoneId`, `file`.
 */
export const uploadDocumentFn = createServerFn({ method: "POST" })
  .validator(async (formData: FormData) => {
    if (!(formData instanceof FormData)) {
      throw new Error("Formulaire de dépôt invalide.");
    }
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new Error("Veuillez sélectionner un fichier.");
    }
    const milestoneRaw = formData.get("milestoneId");
    const meta: UploadDocumentMetaInput = parseOrThrow(
      uploadDocumentMetaSchema,
      {
        projectId: formData.get("projectId"),
        deliverableType: formData.get("deliverableType"),
        title: formData.get("title"),
        milestoneId:
          typeof milestoneRaw === "string" && milestoneRaw.trim() !== ""
            ? milestoneRaw
            : null,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        fileSize: file.size,
      },
    );
    return {
      meta,
      bytes: new Uint8Array(await file.arrayBuffer()),
    };
  })
  .handler(
    async ({
      data,
    }): Promise<ProjectMutationResult<ProjectDocumentDTO>> => {
      const { uploadDocument } = await import("./projects.service.server");
      return uploadDocument(
        await database(),
        await requireActor(),
        data.meta,
        data.bytes,
      );
    },
  );

export const reviewDocumentFn = createServerFn({ method: "POST" })
  .validator(reviewDocumentSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<ProjectDocumentDTO>> => {
    const { reviewDocument } = await import("./projects.service.server");
    return reviewDocument(await database(), await requireActor(), data);
  });

export const downloadDocumentFn = createServerFn({ method: "GET" })
  .validator(documentIdSchema)
  .handler(async ({ data }): Promise<DownloadableDocumentDTO | null> => {
    const { downloadDocument } = await import("./projects.service.server");
    return downloadDocument(await database(), await requireActor(), data);
  });

export const requestMeetingFn = createServerFn({ method: "POST" })
  .validator(requestMeetingSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<ProjectMeetingDTO>> => {
    const { requestMeeting } = await import("./projects.service.server");
    return requestMeeting(await database(), await requireActor(), data);
  });

export const decideMeetingFn = createServerFn({ method: "POST" })
  .validator(decideMeetingSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<ProjectMeetingDTO>> => {
    const { decideMeeting } = await import("./projects.service.server");
    return decideMeeting(await database(), await requireActor(), data);
  });

export const completeMeetingFn = createServerFn({ method: "POST" })
  .validator(completeMeetingSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<ProjectMeetingDTO>> => {
    const { completeMeeting } = await import("./projects.service.server");
    return completeMeeting(await database(), await requireActor(), data);
  });

export const createCommentFn = createServerFn({ method: "POST" })
  .validator(createCommentSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<ProjectCommentDTO>> => {
    const { createComment } = await import("./projects.service.server");
    return createComment(await database(), await requireActor(), data);
  });

export const addressCommentFn = createServerFn({ method: "POST" })
  .validator(addressCommentSchema)
  .handler(async ({ data }): Promise<ProjectMutationResult<ProjectCommentDTO>> => {
    const { addressComment } = await import("./projects.service.server");
    return addressComment(await database(), await requireActor(), data);
  });
