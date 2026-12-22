import * as v from "valibot";

export const serverSchema = v.object({
  DATABASE_URL: v.string(),
  // Local directory where Module 4 deliverable versions are stored.
  UPLOAD_DIR: v.optional(v.string(), "./uploads"),
});

// all prefixed with VITE_
export const clientSchema = v.object({});
