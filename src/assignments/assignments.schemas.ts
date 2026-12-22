import * as v from "valibot";

/**
 * Module 3 — affectation validation schemas.
 *
 * Strict objects: server-managed fields (status, assignedBy, timestamps, ...)
 * are rejected if a client tries to smuggle them into a request.
 */

const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Identifiant manquant."),
);

export const assignSupervisorSchema = v.strictObject({
  assignmentId: idSchema,
  supervisorId: idSchema,
});

export const removeSupervisorSchema = v.strictObject({
  assignmentId: idSchema,
});

export type AssignSupervisorInput = v.InferOutput<
  typeof assignSupervisorSchema
>;
export type RemoveSupervisorInput = v.InferOutput<
  typeof removeSupervisorSchema
>;
