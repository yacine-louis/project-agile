# Features — User Stories 1–6

All UI text is in French to match the existing application. Roles come from
Module 1: `student`, `teacher`, `supervisor`, `responsable` (PFE manager).

## US1 — Propose a PFE Subject

> As a Teacher, I want to submit a new PFE subject proposal, so that students
> can discover potential graduation projects.

| Acceptance criterion | Implementation |
| --- | --- |
| The teacher can create a subject proposal. | `createSubjectFn` (`POST`, permission `subjects:create`) + form on `/dashboard/my-subjects`. Teachers and supervisors hold `subjects:create`. |
| The proposal contains a title and description. | `title` (1–150 chars) and `description` (1–3000 chars), both required, trimmed. |
| The teacher can specify the domain and specialization. | Required `domain` and `specialization` fields (max 100 chars). |
| The teacher can specify the proposed supervision information and available places. | Required `supervisorName`, `supervisionInfo`, and integer `availablePlaces` between 1 and 20. Optional comma-separated `keywords`. |
| Required fields must be completed. | `createSubjectSchema` is a `strictObject`: blank/missing required fields, out-of-range places and unknown server-managed keys are rejected. |
| The proposal is saved with a pending validation status. | The service always inserts `status: "pending"`, `published: false`, `proposedBy: actor.id`. |

Tests: `US1 — propose a PFE subject` in `src/subjects/subjects.service.test.ts`,
`createSubjectSchema` in `src/subjects/subjects.schemas.test.ts`.

## US2 — Modify a Subject Proposal

> As a Teacher, I want to modify my subject proposals, so that I can correct or
> update their information.

| Acceptance criterion | Implementation |
| --- | --- |
| The teacher can consult their proposals. | `listOwnSubjectsFn` (`GET`, permission `subjects:updateOwn`) filters by `proposedBy = session user`. |
| The teacher can modify permitted information. | `updateOwnSubjectFn` (`POST`, permission `subjects:updateOwn`) updates content fields only. `updateSubjectSchema` rejects `status`, `published`, `proposedBy`, `validatedBy`, etc. |
| Unauthorized users cannot modify the proposal. | Service calls `assertPermission("subjects:updateOwn")` then `assertCanManageOwnSubject(actor, proposedBy)`. Another teacher, a student, the manager or an anonymous caller gets 403/401. |
| The system saves the updated information. | `UPDATE subjects SET ... WHERE id = ?`; the response returns the refreshed proposal. |
| The proposal's validation status is handled consistently after modification. | Every owner edit applies `validationResetPatch()`: `status = "pending"`, `published = false`, and clears `validatedBy`, `validatedAt`, `decisionComment`, `publishedAt`. The teacher UI explains that modifications require re-validation. |

Tests: `US2 — modify a subject proposal`,
`validation reset after edit — US2`.

## US3 — Consult Subject Proposals

> As a PFE Manager, I want to consult submitted subject proposals, so that I
> can examine them before making a decision.

| Acceptance criterion | Implementation |
| --- | --- |
| The manager can view submitted proposals. | `listSubmittedSubjectsFn` (`GET`, permission `subjects:validate`, manager only) returns all proposals. |
| The manager can consult complete proposal details. | Cards on `/dashboard/subject-proposals` show title, description, proposer name/email, domain, specialization, keywords, supervisor, supervision info, places, dates and decision metadata. |
| The system displays the current validation status. | `SubjectStatusBadge` shows `En attente` / `Accepté` / `Rejeté`. |
| The manager can distinguish pending, accepted and rejected proposals. | Status filter tabs with counts (`Toutes`, `En attente`, `Acceptés`, `Rejetés`) plus distinct badge styles and the publication badge for accepted subjects. |

Tests: `US3 — consult submitted proposals`.

## US4 — Validate Subject Proposals

> As a PFE Manager, I want to accept or reject subject proposals, so that only
> approved subjects are published.

| Acceptance criterion | Implementation |
| --- | --- |
| The manager can accept a pending proposal. | `validateSubjectFn({ id, decision: "accepted", comment? })`, permission `subjects:validate`. Only `pending` proposals can be processed. |
| The manager can reject a pending proposal. | Same endpoint with `decision: "rejected"`. |
| The system records the decision. | Sets `status`, `validatedBy`, `validatedAt`, and optional trimmed `decisionComment`; shown on manager and teacher views. |
| A rejected proposal is not displayed as an available subject. | Rejection forces `published = false`, `publishedAt = null`; publishing a non-accepted proposal is refused; the public catalogue query only includes `accepted` + `published`. |
| An accepted proposal becomes eligible for publication. | Accepting leaves `published = false`; only an accepted proposal can be published via `setSubjectPublishedFn({ id, published: true })` (permission `subjects:publish`). Unpublishing is also supported. |
| The proposal's status is updated correctly. | Guarded transitions: `pending → accepted/rejected` only once; `accepted → published/unpublished`; edits reset to `pending`. Updates use a status-guarded `WHERE` clause for race safety. |

Tests: `US4 — validate subject proposals`,
`status transition guards — US4`.

## US5 — Publish the Subject Catalogue

> As a Student, I want to browse the available PFE subjects, so that I can find
> a suitable graduation project.

| Acceptance criterion | Implementation |
| --- | --- |
| Students can consult published subjects. | `/dashboard/catalogue` guarded by `subjects:readCatalog`; loader calls `listPublishedSubjectsFn`. |
| Only approved and available subjects are displayed. | SQL filter: `status = "accepted" AND published = true AND available_places > 0`. |
| Each subject displays its relevant information. | Title, description, domain, specialization, supervisor, supervision info, available places, keywords and publication date. The public DTO excludes proposer email and validation internals. |
| Unpublished and rejected subjects are not visible in the public catalogue. | Both the SQL `WHERE` clause and the pure `isPubliclyVisible()` rule enforce it; service tests cover pending, rejected, accepted-unpublished and zero-place proposals. |

Tests: `US5 — publish the subject catalogue`,
`isPubliclyVisible — US5`.

## US6 — Search and Filter Subjects

> As a Student, I want to search and filter available subjects, so that I can
> quickly find subjects matching my interests.

| Acceptance criterion | Implementation |
| --- | --- |
| Students can search by subject title or relevant keywords. | `q` matches case-insensitively against title, keywords (and description); multiple terms are ANDed. Live search on `/dashboard/catalogue` via shared `filterCatalog`. |
| Students can filter by specialization. | Select fed by distinct specializations of the visible catalogue (`catalogFilterOptions`); exact case-insensitive match. |
| Students can filter by domain. | Select fed by distinct domains; exact case-insensitive match. |
| Students can filter by supervisor. | Select fed by distinct `supervisorName` values; exact case-insensitive match. |
| The system displays matching results. | Result count and filtered cards update immediately; empty-state message when nothing matches. |
| Students can reset their filters. | "Réinitialiser" button restores `EMPTY_CATALOG_FILTERS`; `filterCatalog` returns all items with empty filters. |

Tests: `US6 — search and filter subjects`,
`filterCatalog — US6`.

## Access control summary

| Operation | Permission | Roles |
| --- | --- | --- |
| Create proposal | `subjects:create` | `teacher`, `supervisor` |
| List/edit own proposals | `subjects:updateOwn` (+ ownership check) | `teacher`, `supervisor` |
| Consult all submitted proposals | `subjects:validate` | `responsable` |
| Accept / reject proposal | `subjects:validate` | `responsable` |
| Publish / unpublish accepted proposal | `subjects:publish` | `responsable` |
| Browse public catalogue | `subjects:readCatalog` | all authenticated roles |

Permissions are always enforced server-side in both the server-function
wrapper (`requirePermission`) and the service (`assertPermission` /
`assertCanManageOwnSubject`); route guards and hidden links are UX only.
