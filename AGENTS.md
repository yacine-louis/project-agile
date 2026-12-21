# agent.md

Context for AI agents picking up this project. Read this before making changes.

## What this is

A reusable **project template** (TanStack Start scaffold), meant to be copied
and renamed for a new project. It is intentionally generic: no project-specific
name, branding, or domain logic anywhere (the `package.json` name is the
placeholder `tanstack-start-template`). The app currently has one placeholder
route rendering the string `"data"`. Nothing else is built yet: no UI
components, no DB tables, no server functions, no tests. Treat everything
below as the intended stack/conventions, not finished features.

## Using this template (instantiating a new project)

1. Copy this repo; drop `.git` and re-init if you want a fresh history.
2. Rename: set `name` (and `description`/`author`) in `package.json` to the
   new project. Reconcile the license fields — `package.json` says `ISC`
   while `LICENSE` is MIT (see Gotchas).
3. `pnpm install`, create `.env` with `DATABASE_URL=./dev.db` (see
   Environment variables), then `pnpm dev` and confirm it serves on :3000.
4. Replace the placeholders: the `"data"` route in `src/routes/index.tsx`,
   `public/favicon.ico`, `src/assets/icons/logo.svg`, and add a page
   `<title>`/meta in `src/routes/__root.tsx` (none exists yet).
5. Build features following the conventions below; keep project-specific
   choices in the new project's copy of this file, and update this file when
   the stack or conventions change (agents: keep it truthful, not aspirational).

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Package manager | **pnpm 12.18.0** (`packageManager` + `devEngines` in `package.json`) | Never use npm/yarn here; there is a `pnpm-lock.yaml` / `pnpm-workspace.yaml`. |
| Runtime / bundler | **Vite 8** + **Nitro 3 (RC)** | `pnpm start` runs `node .output/server/index.mjs`. Dev server port: **3000**. |
| Language | **TypeScript** (`strict`, ES2024, `moduleResolution: "Bundler"`, `jsx: "react-jsx"`) | `allowImportingTsExtensions` is on. Path alias: `~/` → `./src/`. |
| Framework | **TanStack Start 1.169** (SSR) on **TanStack Router 1.170** | File-based routing in `src/routes/`. React plugin must come **after** the Start plugin in `vite.config.ts`. |
| UI | **React 19.3**, **Tailwind CSS 4** (CSS-first, `@tailwindcss/vite`), **tw-animate-css** | No `tailwind.config.js` — theme lives in `src/styles/app.css`. |
| Components | **shadcn** (style `base-vega`, `rsc: false`, `rtl: true`) on **Base UI** (`@base-ui/react`, not Radix) | Config in `components.json`. Aliases: `~/components`, `~/components/ui`, `~/lib`, `~/hooks`, `~/lib/utils`. No components installed in `src/components/ui/` yet. Icons: **lucide-react**. Font: Inter Variable (`@fontsource-variable/inter`). |
| DB | **Drizzle ORM 1.0.0-rc.5** + **better-sqlite3** (synchronous SQLite) | Schema: `src/db/schema.ts`. Migrations output: `./drizzle/migrations` (not created yet). |
| Validation | **Valibot 1.5** | Used for env schemas (see below). |
| Utilities | `cn` re-exported from `src/lib/utils.ts`; `class-variance-authority` available | Use `cn()` from `~/lib/utils` for class merging. |

## Commands

```bash
pnpm install
pnpm dev          # vite dev on :3000
pnpm build        # vite build && tsc --noEmit   (typecheck is part of build; there is no separate typecheck script)
pnpm start        # node .output/server/index.mjs (after build)
pnpm script <f>   # run a TS file with tsx
pnpm test         # vitest run (unit tests, co-located *.test.ts; config: vitest.config.ts, node env)
pnpm test:watch   # vitest watch mode

pnpm db:generate  # drizzle-kit generate
pnpm db:migrate   # drizzle-kit migrate
pnpm db:push      # drizzle-kit push (dev shortcut)
pnpm db:studio    # drizzle-kit studio
pnpm db:pull      # introspect existing DB into schema
pnpm db:check     # drizzle-kit check
pnpm db:up        # drizzle-kit up
```

Tests use **Vitest** (`vitest.config.ts`, separate from `vite.config.ts` so
tests skip the Start/Nitro/env plugins); test files are co-located
`*.test.ts` under `src/` (Module 1 coverage: auth/RBAC/profile/user-account
schemas and guards). There is still **no linter or formatter** configured.
Verify changes with `pnpm test` and `pnpm build` (includes `tsc --noEmit`,
which also typechecks the test files).

## Environment variables (important)

Env is validated twice; the app will not start with invalid/missing vars.

- Schemas: `src/utils/env.schema.ts` — `serverSchema` (currently only
  `DATABASE_URL: string`, required) and `clientSchema` (currently empty).
- `vite.config.ts` has a custom `validateEnv` Vite plugin that fails fast:
  client vars **must** start with `VITE_`, server vars **must not**.
- Server code: import `serverEnv` from `~/utils/env.server`. It loads `.env`
  via `process.loadEnvFile()` (Node 21.7+) and **throws if imported from
  client code**. Never import it (or `src/db/client.ts`) into client bundles.
- Client code: import `clientEnv` from `~/utils/env.client`.
- There is **no `.env` or `.env.example` in the repo**. Before `pnpm dev`
  works you must create `.env` with at least:

  ```env
  DATABASE_URL=./dev.db
  ```

  `DATABASE_URL` is passed straight to `better-sqlite3`, so it is a local
  file path, not a `sqlite://` URL.

**When adding a new env var:** add it to the matching schema in
`env.schema.ts` first (prefixed correctly), then use `serverEnv`/`clientEnv`.
Do not read `process.env` / `import.meta.env` ad hoc elsewhere.

## Project layout

```
src/
  router.tsx            # createRouter({ routeTree, scrollRestoration, defaultNotFoundComponent })
  server.ts             # TanStack Start server entry (createServerEntry); imports env.server first
  routeTree.gen.ts      # AUTO-GENERATED by TanStack Router — never edit by hand
  routes/
    __root.tsx          # root layout: <html>/<head>, HeadContent, Scripts, devtools, error/notFound boundaries
    index.tsx           # "/" — placeholder; pattern: createFileRoute("/")({ component, loader }), Route.useLoaderData()
  components/
    DefaultCatchBoundary.tsx
    NotFound.tsx
    ui/                 # (does not exist yet) shadcn components go here
  db/
    schema.ts           # Drizzle schema; currently only `relations = defineRelations({})`
    client.ts           # drizzle + better-sqlite3 singleton (global-cached in dev); enables foreign_keys
  lib/utils.ts          # cn() helper
  styles/app.css        # Tailwind 4 entry: @import "tailwindcss", theme tokens, dark theme
  utils/
    env.schema.ts       # Valibot env schemas (source of truth)
    env.server.ts       # serverEnv (server-only)
    env.client.ts       # clientEnv
  assets/icons/logo.svg
public/favicon.ico
drizzle.config.ts       # schema ./src/db/schema.ts, out ./drizzle/migrations, dialect sqlite
vite.config.ts          # plugin order: validateEnv → tailwindcss → tanstackStart → nitro → viteReact
components.json         # shadcn config
agent.md                # this file — agent context for the template
```

## Conventions for agents

- **Routing:** add routes as files under `src/routes/` using
  `createFileRoute`. `routeTree.gen.ts` regenerates on dev/build — don't edit
  or hand-wire it.
- **Server-only code** (DB, env secrets): keep it behind `createServerFn` /
  server entry points; never import `~/db/client` or `~/utils/env.server`
  from a component or route file that ships to the client. `env.server.ts`
  will throw at runtime if you do.
- **DB changes:** define tables + relations in `src/db/schema.ts`, then
  `pnpm db:generate` and commit the migration under `drizzle/migrations/`.
  The Drizzle v1-rc `defineRelations` API is in use — check the installed
  version's API rather than assuming older Drizzle patterns.
- **Styling:** Tailwind 4 CSS-first. Global CSS is `src/styles/app.css`;
  theme colors are CSS variables (`--background`, `--primary`, …) mapped in
  `@theme inline`. Dark mode is **not** the `dark` class — the custom variant
  targets `[data-theme="dark"]`. Use semantic tokens (`bg-background`,
  `text-foreground`, `bg-primary`) over raw colors.
- **shadcn:** add components with the shadcn CLI (`pnpm dlx shadcn@latest add …`
  or similar); they land in `src/components/ui/`, use Base UI primitives and
  lucide icons. `components.json` has `"rtl": true`.
- **Imports:** prefer the `~/` alias (`~/components/...`, `~/lib/utils`,
  `~/db/...`). Relative imports also exist in the scaffold — match the
  neighbouring file's style.
- **Type safety:** `strict` mode, build runs `tsc --noEmit`. Keep it green.
- **Scope discipline:** this is a reusable template — prefer the smallest
  change that satisfies the task; don't add test/lint setups, extra tooling,
  or features that weren't asked for, and don't bake project-specific
  names/branding/domain assumptions into the template itself.

## Gotchas

- Several deps are **RC versions** (Drizzle 1.0.0-rc.5, Nitro 3 RC, TypeScript
  via the native/`typescript6` aliases in `package.json`). APIs may differ
  from stable docs — check `node_modules` types before assuming behavior.
- `pnpm build` = `vite build && tsc --noEmit`; a type error fails the build.
- `.env`, `.output/`, `.tanstack/`, `*.db` are gitignored. Migrations under
  `drizzle/` are not — commit them.
- `cn` comes from the standalone `cn` package, re-exported at `~/lib/utils`.
- License mismatch in the template as shipped: `package.json` says `"license":
  "ISC"` but the `LICENSE` file is MIT — pick one when instantiating.
