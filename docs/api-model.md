# API Model — Module 2

The API is exposed as **TanStack Start server functions** (`createServerFn`).
Each function accepts a validated input (`valibot` schema), resolves the
session user, checks the RBAC permission from Module 1, and delegates to
`src/subjects/subjects.service.server.ts`.

## Endpoints

| Server function | HTTP | Permission | Input schema | Output |
| --- | --- | --- | --- | --- |
| `createSubjectFn` | `POST` | `subjects:create` | `createSubjectSchema` | `SubjectMutationResult` |
| `listOwnSubjectsFn` | `GET` | `subjects:updateOwn` | — | `SubjectProposalDTO[]` |
| `updateOwnSubjectFn` | `POST` | `subjects:updateOwn` + owner check | `updateSubjectSchema` | `SubjectMutationResult` |
| `listSubmittedSubjectsFn` | `GET` | `subjects:validate` | — | `SubjectProposalDTO[]` |
| `validateSubjectFn` | `POST` | `subjects:validate` | `validateSubjectSchema` | `SubjectMutationResult` |
| `setSubjectPublishedFn` | `POST` | `subjects:publish` | `publishSubjectSchema` | `SubjectMutationResult` |
| `listPublishedSubjectsFn` | `GET` | `subjects:readCatalog` | — (returns unfiltered catalogue; client filters) | `PublishedCatalog` |

All endpoints are defined in `src/subjects/subjects.functions.ts`.

## Request schemas (`src/subjects/subjects.schemas.ts`)

All schemas are **strict objects** — unknown keys (e.g. `status`, `published`,
`proposedBy`, `validatedBy`, `validatedAt`, `publishedAt`) are rejected.

### `createSubjectSchema`

```ts
{
  title: string;            // trimmed, 1..150
  description: string;      // trimmed, 1..3000
  domain: string;           // trimmed, 1..100
  specialization: string;   // trimmed, 1..100
  keywords?: string;        // trimmed, 0..300, default ""
  supervisorName: string;   // trimmed, 1..100
  supervisionInfo: string;  // trimmed, 1..1000
  availablePlaces: number;  // integer, 1..20
}
```

### `updateSubjectSchema`

`{ id: string }` (non-empty, trimmed) + all fields of
`createSubjectSchema` (same constraints).

### `validateSubjectSchema`

```ts
{
  id: string;                            // non-empty
  decision: "accepted" | "rejected";     // "pending" is rejected by validation
  comment?: string;                      // trimmed, 0..500, default ""
}
```

### `publishSubjectSchema`

```ts
{
  id: string;
  published: boolean;
}
```

### `catalogFiltersSchema`

```ts
{
  q?: string;               // trimmed, 0..150
  specialization?: string;  // trimmed, 0..100
  domain?: string;          // trimmed, 0..100
  supervisor?: string;      // trimmed, 0..100
}
```

Used for the shared catalogue filter type/rules; all four fields default to
`""`.

## Response models (`src/subjects/subject.constants.ts`)

### `SubjectProposalDTO`

Returned to the owner (teacher/supervisor) and the PFE manager:

```ts
interface SubjectProposalDTO {
  id: string;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string[];
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: number;
  status: "pending" | "accepted" | "rejected";
  published: boolean;
  proposedBy: string;
  proposerName: string;
  proposerEmail: string;
  validatedBy: string | null;
  validatorName: string | null;
  validatedAt: string | null;      // ISO 8601
  decisionComment: string | null;
  publishedAt: string | null;      // ISO 8601
  createdAt: string;               // ISO 8601
  updatedAt: string;               // ISO 8601
}
```

### `PublishedSubjectDTO` (public catalogue)

```ts
interface PublishedSubjectDTO {
  id: string;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string[];
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: number;
  publishedAt: string | null;
  createdAt: string;
}
```

Deliberately excludes `proposedBy`, `proposerName`, `proposerEmail`,
`validatedBy`, `decisionComment` and other validation internals.

### `PublishedCatalog`

```ts
interface PublishedCatalog {
  subjects: PublishedSubjectDTO[];
  domains: string[];          // distinct values across the whole visible catalogue
  specializations: string[];
  supervisors: string[];
}
```

### `SubjectMutationResult`

```ts
type SubjectMutationResult =
  | { ok: true; subject: SubjectProposalDTO }
  | { ok: false; error: string };
```

Business rule refusals (e.g. already processed, cannot publish pending, not
found) return `{ ok: false, error }`. Authentication/authorization failures
throw `UnauthorizedError` (401) or `ForbiddenError` (403).

## Errors

| Error / result | Status | When |
| --- | --- | --- |
| `UnauthorizedError` | 401 | No valid session |
| `ForbiddenError` | 403 | Role lacks the permission, or teacher/supervisor edits another owner's proposal |
| Validation error (Valibot) | rejected before handler | Missing/invalid/unknown field |
| `{ ok: false, error }` | 200 payload | Proposal not found; already validated/rejected; publish attempted on non-accepted proposal |

## Service layer (`subjects.service.server.ts`)

| Function | Authorization | Behavior |
| --- | --- | --- |
| `createSubject(db, actor, input)` | `subjects:create` | Insert with `status = "pending"`, `published = false`, `proposedBy = actor.id` |
| `listOwnSubjects(db, actor)` | `subjects:updateOwn` | Proposals where `proposedBy = actor.id`, newest updated first |
| `updateOwnSubject(db, actor, input)` | `subjects:updateOwn` + `assertCanManageOwnSubject` | Update content + `validationResetPatch()` |
| `listSubmittedSubjects(db, actor)` | `subjects:validate` | All proposals with proposer/validator names, newest first |
| `validateSubject(db, actor, input)` | `subjects:validate` | Pending only; record decision; force unpublished |
| `setSubjectPublished(db, actor, input)` | `subjects:publish` | Publish only when accepted; unpublish always clears `publishedAt` |
| `listPublishedSubjects(db, actor, filters)` | `subjects:readCatalog` | SQL filter `accepted + published + places > 0`; map to public DTO; apply `filterCatalog`; return options |

## Client routes (TanStack Router)

| Route | File | Guard | Purpose |
| --- | --- | --- | --- |
| `/dashboard/my-subjects` | `src/routes/dashboard/my-subjects.tsx` | `requirePermissionRoute(..., "subjects:updateOwn")` | Teacher/supervisor: own proposals, create/edit form |
| `/dashboard/subject-proposals` | `src/routes/dashboard/subject-proposals.tsx` | `requirePermissionRoute(..., "subjects:validate")` | PFE manager: consult, accept/reject, publish/unpublish |
| `/dashboard/catalogue` | `src/routes/dashboard/catalogue.tsx` | `requirePermissionRoute(..., "subjects:readCatalog")` | Student catalogue with search/filter/reset |

Route guards are UX only; server functions and service functions enforce the
same permissions independently.
