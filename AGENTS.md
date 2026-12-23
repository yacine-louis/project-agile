# agent.md

Context for AI agents picking up this project. Read this before making changes.

## What this is

**UniPFE** is a PFE (final-year project) management application built with
TanStack Start. It implements Modules 1–5: authentication and role-based access,
subject proposals, teams/applications/assignments, project monitoring
(milestones, versioned deliverables, meetings, comments), and graduations/defenses
(final dossier verification, scheduling/jury, evaluations, result publication).
Module 6 is future work; see `docs/README.md` and `docs/module5-report.md` for the
current feature map and handoff notes.

This file describes the current implementation and development conventions.
Keep it accurate when the stack or implemented modules change.

## Development setup

1. Install dependencies with `pnpm install` (pnpm 12.18.0).
2. Copy `.env.example` to `.env`; set `DATABASE_URL` to a local SQLite file
   path, for example `./dev.db`.
3. Run `pnpm dev` on port 3000, `pnpm test`, or `pnpm build` as needed.
4. Treat database records and uploaded documents as local data. Do not commit
   them; keep migrations, seed scripts, source tests, and documentation.

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Package manager | **pnpm 12.18.0** (`packageManager` + `devEngines` in `package.json`) | Never use npm/yarn here; there is a `pnpm-lock.yaml` / `pnpm-workspace.yaml`. |
| Runtime / bundler | **Vite 8** + **Nitro 3 (RC)** | `pnpm start` runs `node .output/server/index.mjs`. Dev server port: **3000**. |
| Language | **TypeScript** (`strict`, ES2024, `moduleResolution: "Bundler"`, `jsx: "react-jsx"`) | `allowImportingTsExtensions` is on. Path alias: `~/` → `./src/`. |
| Framework | **TanStack Start 1.169** (SSR) on **TanStack Router 1.170** | File-based routing in `src/routes/`. React plugin must come **after** the Start plugin in `vite.config.ts`. |
| UI | **React 19.3**, **Tailwind CSS 4** (CSS-first, `@tailwindcss/vite`), **tw-animate-css** | No `tailwind.config.js` — theme lives in `src/styles/app.css`. |
| Components | **shadcn** (style `base-vega`, `rsc: false`, `rtl: true`) on **Base UI** (`@base-ui/react`, not Radix) | Config in `components.json`. App components are in `src/components/`; shared UI primitives can go in `src/components/ui/`. Icons: **lucide-react**. Font: Inter Variable (`@fontsource-variable/inter`). |
| DB | **Drizzle ORM 1.0.0-rc.5** + **better-sqlite3** (synchronous SQLite) | Schema: `src/db/schema.ts`; committed migrations are in `./drizzle/migrations`. |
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
pnpm db:migrate   # migration journal absent; prefer db:push for local DB
pnpm db:push      # sync the local SQLite schema (development)
pnpm db:studio    # drizzle-kit studio
pnpm db:pull      # introspect existing DB into schema
pnpm db:check     # drizzle-kit check
pnpm db:up        # drizzle-kit up
```

Tests use **Vitest** (`vitest.config.ts`, separate from `vite.config.ts` so
tests skip the Start/Nitro/env plugins); co-located `*.test.ts` files under
`src/` cover Modules 1–5, including auth/RBAC, profiles, subjects, teams,
applications, assignments, project monitoring, and graduations/defenses. There
is still **no linter or formatter** configured. Verify changes with `pnpm test`
and `pnpm build` (includes `tsc --noEmit`, which also typechecks the test files).

## Environment variables (important)

Env is validated twice; the app will not start with invalid/missing vars.

- Schemas: `src/utils/env.schema.ts` — `serverSchema` requires
  `DATABASE_URL` and accepts optional `UPLOAD_DIR` (defaults to `./uploads`);
  `clientSchema` is currently empty.
- `vite.config.ts` has a custom `validateEnv` Vite plugin that fails fast:
  client vars **must** start with `VITE_`, server vars **must not**.
- Server code: import `serverEnv` from `~/utils/env.server`. It loads `.env`
  via `process.loadEnvFile()` (Node 21.7+) and **throws if imported from
  client code**. Never import it (or `src/db/client.ts`) into client bundles.
- Client code: import `clientEnv` from `~/utils/env.client`.
- `.env.example` documents the required local setting. Copy it to `.env`
  before running the app; never commit `.env`.

  `DATABASE_URL` is passed straight to `better-sqlite3`, so it is a local
  file path, not a `sqlite://` URL.

**When adding a new env var:** add it to the matching schema in
`env.schema.ts` first (prefixed correctly), then use `serverEnv`/`clientEnv`.
Do not read `process.env` / `import.meta.env` ad hoc elsewhere.

## Project layout

```
src/
  router.tsx            # createRouter({ routeTree, scrollRestoration, defaultNotFoundComponent })
  server.ts             # TanStack Start server entry; imports env.server first
  routeTree.gen.ts      # AUTO-GENERATED by TanStack Router — never edit by hand
  routes/               # landing, login, and role-based dashboard workflows
  components/           # shared app components and error/not-found boundaries
  auth/                 # authentication, permissions, and role guards
  subjects/             # Module 2: subject proposals and catalogue
  teams/                # Module 3: teams and invitations
  applications/         # Module 3: applications and review
  assignments/          # Module 3: allocations and supervisor assignment
  projects/             # Module 4: milestones, documents, meetings, comments
  graduations/          # Module 5: final dossier, scheduling/jury, evaluations, results
  db/
    schema.ts           # Drizzle schema and relations for Modules 1–5
    client.ts           # drizzle + better-sqlite3 singleton; enables foreign_keys
  lib/utils.ts          # cn() helper
  styles/app.css        # Tailwind 4 theme and global styles
  utils/                # Valibot environment schema and env accessors
  assets/icons/logo.svg
public/favicon.ico
drizzle.config.ts       # schema ./src/db/schema.ts, out ./drizzle/migrations, dialect sqlite
vite.config.ts           # validateEnv → tailwindcss → tanstackStart → nitro → viteReact
components.json          # shadcn config
AGENTS.md                # project context and agent conventions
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
  `~/db/...`). Match the neighbouring file's style where relative imports exist.
- **Type safety:** `strict` mode, build runs `tsc --noEmit`. Keep it green.
- **Scope discipline:** prefer the smallest change that satisfies the task;
  don't add test/lint setups, extra tooling, or features that weren't asked for.

## Gotchas

- Several deps are **RC versions** (Drizzle 1.0.0-rc.5, Nitro 3 RC, TypeScript
  via the native/`typescript6` aliases in `package.json`). APIs may differ
  from stable docs — check installed types before assuming behavior.
- `pnpm build` = `vite build && tsc --noEmit`; a type error fails the build.
- `.env`, `.output/`, `.tanstack/`, `*.db`, and `uploads/` are gitignored.
  Migrations under `drizzle/` are not — commit them.
- `cn` comes from the standalone `cn` package, re-exported at `~/lib/utils`.
- There is a license mismatch: `package.json` says `"license": "ISC"` while
  the `LICENSE` file is MIT. Reconcile this before publishing.
