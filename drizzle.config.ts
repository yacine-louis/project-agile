import { serverEnv } from "./src/utils/env.server";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle/migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: serverEnv.DATABASE_URL,
  },
});
