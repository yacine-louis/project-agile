import { defineConfig, loadEnv, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { clientSchema, serverSchema } from "./src/utils/env.schema.ts";
import { nitro } from "nitro/vite";
import * as v from "valibot";

export default defineConfig({
  server: {
    port: 3000,
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    validateEnv({ clientSchema, serverSchema }),
    tailwindcss(),
    tanstackStart({ srcDirectory: "src" }),
    nitro(),
    // react's vite plugin must come after start's vite plugin
    viteReact(),
  ],
});

type EnvSchema = v.ObjectSchema<v.ObjectEntries, any>;
interface ValidateEnvOptions {
  clientSchema: EnvSchema;
  serverSchema: EnvSchema;
  /** Prefix Vite exposes to the browser. Must match Vite's `envPrefix`. */
  prefix?: string;
}
export function validateEnv({
  clientSchema,
  serverSchema,
  prefix = "VITE_",
}: ValidateEnvOptions): Plugin {
  return {
    name: "validate-env",
    config(config, { mode }) {
      const root = config.root ?? process.cwd();
      const errors: string[] = [];

      // 1. Naming rules, checked on the schemas themselves
      for (const key of Object.keys(clientSchema.entries)) {
        if (!key.startsWith(prefix)) {
          errors.push(
            `  [client] ${key}: client variables must start with ${prefix}`,
          );
        }
      }
      for (const key of Object.keys(serverSchema.entries)) {
        if (key.startsWith(prefix)) {
          errors.push(
            `  [server] ${key}: ${prefix} variables are exposed to the browser, do not use them for server secrets`,
          );
        }
      }

      // 2. Client: only what Vite would expose in import.meta.env
      const clientResult = v.safeParse(
        clientSchema,
        loadEnv(mode, root, prefix),
      );
      if (!clientResult.success) {
        for (const issue of clientResult.issues) {
          errors.push(
            `  [client] ${v.getDotPath(issue) ?? "?"}: ${issue.message}`,
          );
        }
      }

      // 3. Server: all variables from .env files plus process.env
      const serverResult = v.safeParse(serverSchema, loadEnv(mode, root, ""));
      if (!serverResult.success) {
        for (const issue of serverResult.issues) {
          errors.push(
            `  [server] ${v.getDotPath(issue) ?? "?"}: ${issue.message}`,
          );
        }
      }

      if (errors.length > 0) {
        throw new Error(`Invalid environment variables:\n${errors.join("\n")}`);
      }
    },
  };
}
