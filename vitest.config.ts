import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Standalone test config — deliberately separate from `vite.config.ts`
 * so tests don't load the TanStack Start / Nitro plugins or the env
 * validation plugin. Module 1 tests are pure/server-logic (node env);
 * add a DOM environment per-file when UI component tests appear.
 */
export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
