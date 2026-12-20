import * as v from "valibot";

export const serverSchema = v.object({
  DATABASE_URL: v.string(),
});

// all prefixed with VITE_
export const clientSchema = v.object({});
