import * as v from "valibot";

const idSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Identifiant manquant."),
);

export const markNotificationReadSchema = v.strictObject({
  notificationId: idSchema,
});

export type MarkNotificationReadInput = v.InferOutput<
  typeof markNotificationReadSchema
>;
