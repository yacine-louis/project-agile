# UniPFE — Documentation (Modules 2–5)

This folder documents the implemented modules of the PFE management platform:
- **Module 2** — Gestion des sujets de PFE (User Stories 1–6)
- **Module 3** — Équipes, candidatures et affectations ([module3-report.md](./module3-report.md))
- **Module 4** — Suivi et encadrement des PFE ([module4-report.md](./module4-report.md))
- **Module 5** — Gestion des soutenances ([module5-report.md](./module5-report.md))

| Document | Contents |
| --- | --- |
| [features.md](./features.md) | Feature list, acceptance criteria → implementation/tests mapping (Modules 2–5) |
| [data-model.md](./data-model.md) | Relational data model, tables, relationships and lifecycles (Modules 2–5) |
| [api-model.md](./api-model.md) | Server functions, validation schemas, DTOs, permissions and error model (Modules 2–5) |
| [module3-report.md](./module3-report.md) | Module 3 implementation report |
| [module4-report.md](./module4-report.md) | Module 4 implementation report |
| [module5-report.md](./module5-report.md) | Module 5 implementation report and handoff notes |
| [uml/use-case-diagram.md](./uml/use-case-diagram.md) | UML use case view (Module 2) |
| [uml/class-diagram.md](./uml/class-diagram.md) | UML class diagram (Module 2) |
| [uml/sequence-diagrams.md](./uml/sequence-diagrams.md) | Sequence diagrams (Module 2) |
| [uml/state-diagram.md](./uml/state-diagram.md) | UML state machine for a subject proposal (Module 2) |
| [uml/activity-diagram.md](./uml/activity-diagram.md) | Activity diagram of the subject workflow (Module 2) |

## Code map (Modules 2–5)

```
src/
  subjects/                     # Module 2: proposals, validation, catalogue
  teams/                        # Module 3: teams & invitations
  applications/                 # Module 3: applications & review
  assignments/                  # Module 3: allocations & supervisor assignment
  projects/                     # Module 4: milestones, versioned deliverables, meetings, comments
    project.constants.ts        # statuses, labels, limits, DTOs (client-safe)
    projects.schemas.ts         # Valibot strict input schemas
    projects.logic.ts           # pure business rules (progress, versioning, checks)
    documentStorage.server.ts   # local disk storage under UPLOAD_DIR (lazy env lookup)
    projects.service.server.ts  # DB access + authorization + transactions
    projects.functions.ts       # TanStack Start server functions (incl. FormData upload)
    projects.service.test.ts    # unit + integration tests (in-memory SQLite + storage stub)
  components/
    SubjectStatusBadge.tsx      # status / publication badges
    ApplicationStatusBadge.tsx  # application / invitation badges
    AssignmentStatusBadge.tsx   # assignment badges
  routes/dashboard/
    my-subjects.tsx             # teacher/supervisor: own proposals
    subject-proposals.tsx       # PFE manager: validate/publish
    catalogue.tsx               # student: published catalogue
    my-team.tsx                 # student: team & invitations
    applications.tsx            # student: apply & track applications
    application-reviews.tsx     # teacher/supervisor: applications to own subjects
    assignments.tsx             # PFE manager: allocations & supervisors
    projects/index.tsx          # student/supervisor/manager: accessible PFE list
    projects/$projectId.tsx     # student/supervisor/manager: milestones, docs, meetings, comments
  db/schema.ts                  # Drizzle schema (all tables Modules 1–4)
drizzle/migrations/             # SQL migration files replayed by tests
```

## Running the checks

```bash
pnpm test    # 176 tests across 15 files (Modules 1–4, works without .env)
pnpm build   # vite build (regenerates routeTree.gen.ts) && tsc --noEmit
```

> Note: use `pnpm db:push` (not `pnpm db:migrate`, as there is no migration
> journal in `drizzle/migrations/`) to sync `dev.db`. Tests run against an
> in-memory SQLite database built from the real SQL files in
> `drizzle/migrations/`.

