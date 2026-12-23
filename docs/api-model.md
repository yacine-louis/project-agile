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

---

# API Model — Module 3 (Équipes, candidatures, affectations)

Same conventions as Module 2: **TanStack Start server functions**
(`createServerFn`), valibot strict schemas, session user resolved server-side,
RBAC permission re-checked in the function **and** in the service layer.

## Endpoints — Équipes (`src/teams/teams.functions.ts`)

| Server function | HTTP | Permission | Input schema | Output |
| --- | --- | --- | --- | --- |
| `createTeamFn` | `POST` | `teams:create` | `createTeamSchema` | `TeamMutationResult` |
| `renameTeamFn` | `POST` | `teams:create` (leader only) | `renameTeamSchema` | `TeamMutationResult` |
| `deleteTeamFn` | `POST` | `teams:create` (leader only) | `deleteTeamSchema` | `TeamDeletionResult` |
| `getTeamOverviewFn` | `GET` | `teams:create` | — | `TeamOverview` |
| `listStudentCandidatesFn` | `GET` | `teams:invite` | — | `StudentCandidateDTO[]` |
| `inviteStudentFn` | `POST` | `teams:invite` | `inviteStudentSchema` | `InvitationMutationResult` |
| `respondInvitationFn` | `POST` | `teams:invite` | `respondInvitationSchema` | `InvitationMutationResult` |
| `cancelInvitationFn` | `POST` | `teams:invite` | `cancelInvitationSchema` | `InvitationMutationResult` |

## Endpoints — Candidatures (`src/applications/applications.functions.ts`)

| Server function | HTTP | Permission | Input schema | Output |
| --- | --- | --- | --- | --- |
| `submitApplicationFn` | `POST` | `applications:create` | `applyToSubjectSchema` | `ApplicationMutationResult` |
| `listOwnApplicationsFn` | `GET` | `applications:readOwn` | — | `ApplicationDTO[]` |
| `listApplicationsForReviewFn` | `GET` | `assignments:manage` **or** `applications:reviewOwnSubject` | — | `ApplicationDTO[]` |
| `reviewApplicationFn` | `POST` | `assignments:manage` **or** `applications:reviewOwnSubject` | `reviewApplicationSchema` | `ApplicationMutationResult` |

## Endpoints — Affectations (`src/assignments/assignments.functions.ts`)

| Server function | HTTP | Permission | Input schema | Output |
| --- | --- | --- | --- | --- |
| `listAssignmentsFn` | `GET` | `assignments:manage` | — | `AssignmentDTO[]` |
| `listSupervisorCandidatesFn` | `GET` | `assignments:manage` | — | `SupervisorCandidateDTO[]` |
| `assignSupervisorFn` | `POST` | `assignments:manage` | `assignSupervisorSchema` | `AssignmentMutationResult` |
| `removeSupervisorFn` | `POST` | `assignments:manage` | `removeSupervisorSchema` | `AssignmentMutationResult` |
| `getOwnAssignmentFn` | `GET` | `applications:readOwn` | — | `AssignmentDTO \| null` |

### Why two permissions on review endpoints

The PFE manager (`responsable`) holds `assignments:manage` but **not**
`applications:reviewOwnSubject`, while teachers/supervisors hold the opposite.
No single permission covers both, so the review endpoints accept either one
(`requireReviewer()` in `applications.functions.ts`); the service layer then
restricts teachers/supervisors to the subjects they proposed. The permission
matrix in `src/auth/permissions.ts` was not modified.

## Request schemas

```ts
// src/teams/teams.schemas.ts
createTeamSchema        = { name: string }                       // 2..80, trimmed
inviteStudentSchema     = { teamId: string, inviteeId: string }  // uuid
respondInvitationSchema = { invitationId: string, decision: "accepted" | "rejected" }
cancelInvitationSchema  = { invitationId: string }

// src/applications/applications.schemas.ts
applyToSubjectSchema    = { subjectId: string, message?: string }        // <= 500
reviewApplicationSchema = { applicationId: string, decision: "accepted" | "rejected", comment?: string } // <= 500

// src/assignments/assignments.schemas.ts
assignSupervisorSchema  = { assignmentId: string, supervisorId: string }
removeSupervisorSchema  = { assignmentId: string }
```

All are `v.strictObject` — server-managed fields (`status`, `decisionBy`,
`supervisorId` on an assignment, …) are rejected if sent by the client.

## Error semantics

Business conflicts are returned as `{ ok: false, error: string }` with an
explicit French message (e.g. “Conflit : cette équipe est déjà affectée à un
autre sujet…”, “Ce sujet n'a plus de place disponible.”). Authorisation
failures throw `UnauthorizedError` (401) / `ForbiddenError` (403) from
`src/auth/authorize.server.ts`. Input validation failures are rejected by the
valibot validator before the handler runs.

---

# API Model — Module 4 (Suivi et encadrement des PFE)

Defined in `src/projects/projects.functions.ts` with Valibot strict schemas in
`src/projects/projects.schemas.ts` and service implementations in
`src/projects/projects.service.server.ts`.

## Endpoints (`src/projects/projects.functions.ts`)

| Server function | HTTP | Permission / ownership guard | Input schema | Output |
| --- | --- | --- | --- | --- |
| `listProjectsFn` | `GET` | `projects:readOwn` \| `projects:readSupervised` \| `projects:readAll` | — | `ProjectSummaryDTO[]` |
| `getProjectFn` | `GET` | `canAccessProject` | `projectIdSchema` | `ProjectDetailDTO` |
| `createMilestoneFn` | `POST` | `milestones:manageSupervised` + `canSuperviseProject` | `createMilestoneSchema` | `ProjectMutationResult<MilestoneDTO>` |
| `updateMilestoneFn` | `POST` | `milestones:manageSupervised` + `canSuperviseProject` | `updateMilestoneSchema` | `ProjectMutationResult<MilestoneDTO>` |
| `updateMilestoneStatusFn` | `POST` | `progress:updateOwn` (member) \| `milestones:manageSupervised` (supervisor/manager) | `updateMilestoneStatusSchema` | `ProjectMutationResult<MilestoneDTO>` |
| `deleteMilestoneFn` | `POST` | `milestones:manageSupervised` + `canSuperviseProject` | `deleteMilestoneSchema` | `ProjectMutationResult<{ id: string }>` |
| `uploadDocumentFn` | `POST` | `documents:uploadOwn` + `isProjectMember` | `FormData` + `uploadDocumentMetaSchema` | `ProjectMutationResult<ProjectDocumentDTO>` |
| `reviewDocumentFn` | `POST` | `documents:reviewSupervised` + `canSuperviseProject` | `reviewDocumentSchema` | `ProjectMutationResult<ProjectDocumentDTO>` |
| `downloadDocumentFn` | `GET` | `canAccessProject` | `documentIdSchema` | `DownloadableDocumentDTO \| null` |
| `requestMeetingFn` | `POST` | `meetings:requestOwn` + `isProjectMember` | `requestMeetingSchema` | `ProjectMutationResult<ProjectMeetingDTO>` |
| `decideMeetingFn` | `POST` | `meetings:manageSupervised` + `canSuperviseProject` | `decideMeetingSchema` | `ProjectMutationResult<ProjectMeetingDTO>` |
| `completeMeetingFn` | `POST` | `meetings:manageSupervised` + `canSuperviseProject` | `completeMeetingSchema` | `ProjectMutationResult<ProjectMeetingDTO>` |
| `createCommentFn` | `POST` | `comments:createSupervised` + `canSuperviseProject` | `createCommentSchema` | `ProjectMutationResult<ProjectCommentDTO>` |
| `addressCommentFn` | `POST` | `comments:addressOwn` + `isProjectMember` | `addressCommentSchema` | `ProjectMutationResult<ProjectCommentDTO>` |

## Notes

* `uploadDocumentFn` expects a `FormData` payload with `projectId`,
  `deliverableType`, `title`, optional `milestoneId`, and `file` (`File`, max
  5 MB, allow-listed extensions).
* `proposedAt` uses `YYYY-MM-DDTHH:mm` (interpreted as UTC); `dueDate` uses
  `YYYY-MM-DD` (end of UTC day).
* `reviewDocumentFn` requires a non-empty `comment` when
  `decision === "revision_requested"`.
* Client routes: `/dashboard/projects` (`src/routes/dashboard/projects/index.tsx`)
  and `/dashboard/projects/$projectId`
  (`src/routes/dashboard/projects/$projectId.tsx`), guarded by
  `requireAnyPermissionRoute`.

---

# API Model — Module 5 (Gestion des soutenances)

Defined in `src/graduations/graduations.functions.ts` with strict Valibot schemas in
`src/graduations/graduations.schemas.ts` and service logic in
`src/graduations/graduations.service.server.ts`.

## Endpoints

| Server function | HTTP | Permission / ownership guard | Input schema | Output |
| --- | --- | --- | --- | --- |
| `listGraduationsFn` | `GET` | accessible graduations by role/ownership | — | `GraduationSummaryDTO[]` |
| `getGraduationFn` | `GET` | `canAccessGraduation` | `graduationIdSchema` | `GraduationDetailDTO` |
| `submitFinalDossierFn` | `POST` | `defenses:submitFinalOwn` + team member | `submitFinalDossierSchema` | `GraduationMutationResult<GraduationDetailDTO>` |
| `verifyDossierFn` | `POST` | `defenses:manage` | `verifyDossierSchema` | `GraduationMutationResult<GraduationDetailDTO>` |
| `scheduleGraduationFn` | `POST` | `defenses:manage` | `scheduleGraduationSchema` | `GraduationMutationResult<GraduationDetailDTO>` |
| `unscheduleGraduationFn` | `POST` | `defenses:manage` | `unscheduleGraduationSchema` | `GraduationMutationResult<GraduationDetailDTO>` |
| `submitEvaluationFn` | `POST` | `defenses:evaluate` + assigned jury member | `submitEvaluationSchema` | `GraduationMutationResult<GraduationDetailDTO>` |
| `publishGraduationResultsFn` | `POST` | `defenses:publishResults` | `publishGraduationResultsSchema` | `GraduationMutationResult<GraduationDetailDTO>` |
| `downloadGraduationDocumentFn` | `GET` | `canAccessGraduation` (+ jury dossier restriction) | `downloadGraduationDocumentSchema` | `DownloadableDocumentDTO \| null` |

## Notes

- `scheduledAt` uses `YYYY-MM-DDTHH:mm` and is interpreted as UTC.
- `submitFinalDossierFn` accepts selected accepted Module 4 report/presentation document IDs (no duplicate upload).
- `scheduleGraduationFn` replaces jury composition atomically and rejects room/jury/team conflicts.
- `submitEvaluationFn` upserts one evaluation per jury member; score is 0–20.
- `publishGraduationResultsFn` requires deliberation and all jury evaluations; average/result are computed server-side.
- UI routes: `/dashboard/graduations` and `/dashboard/graduations/$graduationId`.
