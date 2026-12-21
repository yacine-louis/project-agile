# Module 2 — Gestion des sujets de PFE (documentation)

This folder documents the features added for **User Stories 1–6** of the PFE
subject management module.

| Document | Contents |
| --- | --- |
| [features.md](./features.md) | Feature list, user stories, acceptance criteria → implementation/tests mapping |
| [data-model.md](./data-model.md) | Relational data model, `subjects` table, relationships and lifecycle |
| [api-model.md](./api-model.md) | Server functions, validation schemas, DTOs, permissions and error model |
| [uml/use-case-diagram.md](./uml/use-case-diagram.md) | UML use case view (actors and use cases) |
| [uml/class-diagram.md](./uml/class-diagram.md) | UML class diagram of the module |
| [uml/sequence-diagrams.md](./uml/sequence-diagrams.md) | Sequence diagrams for propose/edit, validate/publish, browse/search |
| [uml/state-diagram.md](./uml/state-diagram.md) | UML state machine for a subject proposal |
| [uml/activity-diagram.md](./uml/activity-diagram.md) | Activity diagram of the end-to-end workflow |

## Code map

```
src/
  subjects/
    subject.constants.ts        # statuses, labels, limits, DTOs (client-safe)
    subjects.schemas.ts         # Valibot strict input schemas
    subjects.logic.ts           # pure business rules (visibility, reset, filters)
    subjects.service.server.ts  # DB access + authorization + transitions
    subjects.functions.ts       # TanStack Start server functions
    *.test.ts                   # schema, logic and in-memory SQLite service tests
  components/
    SubjectStatusBadge.tsx      # status / publication badges
  routes/dashboard/
    my-subjects.tsx             # teacher/supervisor: list + create + edit own proposals
    subject-proposals.tsx       # PFE manager: consult, accept/reject, publish/unpublish
    catalogue.tsx               # student: published catalogue with search & filters
  db/schema.ts                  # `subjects` table (Drizzle)
drizzle/migrations/
  20261221103113_brown_the_executioner/migration.sql  # creates `subjects`
```

## Running the checks

```bash
pnpm test    # 93 tests across 10 files, including Module 2 schema/logic/service tests
pnpm build   # vite build (regenerates routeTree.gen.ts) && tsc --noEmit
```

> Note: the tests run the service layer against an in-memory SQLite database
> built from the real files in `drizzle/migrations/`, so the table schema and
> SQL queries are verified, not mocked.
