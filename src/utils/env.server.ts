import * as v from "valibot";
import { serverSchema } from "./env.schema";

if (typeof window !== "undefined") {
  throw new Error(
    "env.server.ts was imported in client code. Use clientEnv instead.",
  );
}

try {
  process.loadEnvFile(); // Node 21.7+; never overrides vars already set
} catch (err) {
  // no .env file (e.g. production, where the host injects real env vars)
}

export const serverEnv = v.parse(serverSchema, process.env);
