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

---

# Features — Module 3 (Équipes, candidatures, affectations)

All UI text is in French. Module 3 reuses the Module 1 roles/permissions
(`teams:create`, `teams:invite`, `applications:create`,
`applications:readOwn`, `applications:reviewOwnSubject`,
`assignments:manage`) and the Module 2 subject catalogue; no existing
permission, entity or endpoint was changed.

## US7 — Constitution des équipes (binômes)

> As a Student, I want to create my PFE team and invite another student, so
> that we can apply for a subject together.

| Acceptance criterion | Implementation |
| --- | --- |
| A student can create a team (binôme) and becomes its leader. | `createTeamFn` (`POST`, `teams:create`) → `createTeam`; inserts the team and a `team_members` row with role `leader` in one transaction. |
| A student can invite another student. | `inviteStudentFn` (`POST`, `teams:invite`) → `inviteStudent`; only a member of the team may invite, the invitee must be an active student without a team. |
| The invited student can accept or reject. | `respondInvitationFn` (`POST`, `teams:invite`) → `respondToInvitation`; accepting adds the member, rejects/completes the team. |
| Members and invitation statuses are visible. | `getTeamOverviewFn` (`GET`, `teams:create`) returns the team, its members and sent/received invitations with statuses (`pending`, `accepted`, `rejected`, `cancelled`). |
| A student cannot belong to two teams. | `team_members.user_id` is `UNIQUE`; the service re-checks inside the transaction and returns a clear French error. |
| Duplicate invitations are impossible. | Partial unique index `team_invitations_pending_unique` on `(team_id, invitee_id) WHERE status = 'pending'` + service check. |
| Only authorised users can act. | Every server function re-checks the RBAC permission server-side; the service layer also verifies team membership/leadership. |
| Invalid/conflicting operations are handled. | `checkInvitationEligibility` / `checkInvitationResponse` (`src/teams/teams.logic.ts`) return explicit reasons (team full, already in a team, invitation already answered, own invitation, …). |
| The leader can rename the team. | `renameTeamFn` (`POST`, `teams:create`, leader only) → `renameTeam`; name normalised (trim + collapsed spaces) and validated by `renameTeamSchema` (2–80 chars); other members/outsiders get a 403. |
| The leader can delete the team permanently, after confirmation. | `deleteTeamFn` (`POST`, `teams:create`, leader only) → `deleteTeam`; the UI shows an inline confirmation ("Confirmez-vous la suppression définitive de l'équipe « … » ?") before calling the endpoint. Memberships, invitations and candidatures are deleted in the same transaction. Refused with a clear message when the team is already assigned to a subject (`checkTeamDeletion`), so a PFE assignment can never be silently dropped. |

UI: `/dashboard/my-team` (create team, members, pending received
invitations, invite picker, sent invitations with cancel, history, rename
form and delete-with-confirmation zone for the leader).

Tests: `src/teams/teams.logic.test.ts`, `src/teams/teams.service.test.ts`.

## US8/US9 — Candidatures

> As a Student team, I want to apply for a published subject and track my
> applications.

| Acceptance criterion | Implementation |
| --- | --- |
| Published subjects from the Module 2 catalogue are displayed. | `/dashboard/applications` reuses `listPublishedSubjectsFn` (`subjects:readCatalog`); no separate subject system. |
| A team applies for a subject with an optional message. | `submitApplicationFn` (`POST`, `applications:create`) → `submitApplication`; message normalised and capped at 500 chars. |
| Applications are tracked (pending / accepted / rejected). | `listOwnApplicationsFn` (`GET`, `applications:readOwn`) returns the team's applications with status, decision author/date/comment. |
| The team's own assignment is visible. | `getOwnAssignmentFn` (`GET`, `applications:readOwn`) returns subject, supervisor and assignment status. |
| Duplicates and invalid applications are prevented. | Unique index `applications_team_subject_unique` on `(team_id, subject_id)`; `checkApplicationEligibility` requires a complete binôme, no existing assignment, a published accepted subject with places left, and one application per subject. |
| Permissions are respected. | Server-side RBAC check + service-level ownership check (the actor must belong to the team). |

UI: `/dashboard/applications`.

Tests: `src/applications/applications.service.test.ts`.

## US10/US11 — Affectations

> As the PFE manager (responsable), I want to review applications, allocate
> subjects to teams and assign supervisors.

| Acceptance criterion | Implementation |
| --- | --- |
| Applications are listed with team and subject information. | `listApplicationsForReviewFn` (`GET`, `assignments:manage` or `applications:reviewOwnSubject`) → `listApplicationsForReview`; the manager sees all, a teacher/supervisor only the applications to subjects they proposed. |
| The manager accepts or rejects an application. | `reviewApplicationFn` (`POST`, same guard) → `reviewApplication`. Accepting creates the assignment (`awaiting_supervisor`), decrements `subjects.available_places` and auto-rejects the team's other pending applications — all in one transaction. |
| Subjects are assigned to teams. | The assignment row is the allocation; a team has at most one assignment (`assignments.team_id` UNIQUE) and an application produces at most one assignment (`assignments.application_id` UNIQUE). |
| Supervisors are assigned. | `assignSupervisorFn` (`POST`, `assignments:manage`) → `assignSupervisor`; `listSupervisorCandidatesFn` returns active `teacher`/`supervisor` accounts; `removeSupervisorFn` detaches the current supervisor. |
| Assignment conflicts are prevented and explained. | `checkApplicationReview` (team already assigned, subject unpublished, no place left → “Conflit : …”), `checkSupervisorAssignment` (assignment already has a supervisor, inactive account, wrong role), `checkSupervisorRemoval`. |
| Assignment status is displayed. | `listAssignmentsFn` (`GET`, `assignments:manage`) returns `awaiting_supervisor` / `active` with subject, team, members, supervisor and dates. |
| Only authorised users can manage. | `assignments:manage` for the manager; `applications:reviewOwnSubject` for teachers/supervisors (own subjects only). |

UI: `/dashboard/assignments` (responsable), `/dashboard/application-reviews`
(teacher/supervisor).

Tests: `src/assignments/assignments.service.test.ts`.

---

# Features — Module 4 (Suivi et encadrement des PFE)

All UI text is in French. Module 4 builds on top of Module 3 assignments
(`projectId === assignments.id`) and reuses the Module 1 permissions matrix
(`projects:readOwn`, `projects:readSupervised`, `projects:readAll`,
`progress:updateOwn`, `milestones:manageSupervised`, `documents:uploadOwn`,
`documents:reviewSupervised`, `meetings:requestOwn`,
`meetings:manageSupervised`, `comments:createSupervised`,
`comments:addressOwn`).

## Suivi de l'avancement

| Acceptance criterion | Implementation |
| --- | --- |
| Accessible projects are scoped by role/ownership. | `listProjectsFn` / `getProjectFn` enforce `canAccessProject` (team members, assigned supervisor, or `responsable`). |
| Milestones and deadlines can be managed by supervisor/manager. | `createMilestoneFn`, `updateMilestoneFn`, `deleteMilestoneFn` (`milestones:manageSupervised` + `canSuperviseProject`); max 30 milestones per project. |
| Progress state and percentage are tracked automatically. | `computeProgress()` derives `progressPercent`, `overdueMilestoneCount`, `nextDeadline` and `state` (`not_started` / `in_progress` / `completed` / `at_risk`). |
| Students and supervisors can update milestone status. | `updateMilestoneStatusFn` (`progress:updateOwn` for team members, `milestones:manageSupervised` for supervisor/manager). |

## Gestion documentaire et validation des livrables

| Acceptance criterion | Implementation |
| --- | --- |
| Teams upload versioned intermediate deliverables. | `uploadDocumentFn` (`POST`, `FormData`, `documents:uploadOwn` + `isProjectMember`); immutable version incremented per `(assignment_id, deliverable_type)` with unique DB index. |
| Files are validated and stored safely. | Allow-listed extensions, 5 MB cap, size match check, path-traversal protection and local storage under `UPLOAD_DIR` (default `./uploads`). |
| Versions can be downloaded by authorised project participants. | `downloadDocumentFn` (`GET`, `canAccessProject`) returns base64 bytes converted to a `Blob` in the browser. |
| Supervisors accept or request revision on each version. | `reviewDocumentFn` (`documents:reviewSupervised` + `canSuperviseProject`); a non-empty comment is required for `revision_requested`; one decision per version. |

## Interactions (rendez-vous et commentaires)

| Acceptance criterion | Implementation |
| --- | --- |
| Teams request meetings with their supervisor. | `requestMeetingFn` (`meetings:requestOwn` + `isProjectMember`); proposed UTC datetime must be in the future. |
| Supervisors accept/decline and complete meetings. | `decideMeetingFn` (`accepted` / `declined` with optional note) and `completeMeetingFn` (`accepted` → `completed`). |
| Supervisors post feedback and teams track acknowledgement. | `createCommentFn` (general or linked to a deliverable version) and `addressCommentFn` (one-way `addressed = true` by team members). |

UI: `/dashboard/projects` (`src/routes/dashboard/projects/index.tsx`),
`/dashboard/projects/$projectId` (`src/routes/dashboard/projects/$projectId.tsx`).

Tests: `src/projects/projects.service.test.ts` (11 tests). Full details and
Modules 5–6 handoff notes: [module4-report.md](./module4-report.md).

---

## Module 5 — Gestion des soutenances (dossier final, jury, résultats)

All new Module 5 code/routes use the `graduation` naming. Existing RBAC IDs keep the `defenses:*` prefix.

### Dépôt final & vérification du dossier

| Acceptance criterion | Implementation |
| --- | --- |
| Student team submits final dossier (report + presentation). | `submitFinalDossierFn` (`POST`, `defenses:submitFinalOwn` + team member + project access). Selects accepted Module 4 `report` and `presentation` versions; optional `repositoryUrl`, `jiraBoardUrl`, `notes`. |
| Dossier completeness is checked. | Service requires assigned supervisor, both selected documents accepted and of correct type, same project, and no non-accepted deliverables pending review. |
| Manager verifies or requests correction. | `verifyDossierFn` (`POST`, `defenses:manage`): `submitted/correction_requested -> ready` or `-> correction_requested`; correction requires a mandatory comment. |
| Verified dossier is frozen until correction cycle. | Resubmission blocked once `ready` (and later states except correction flow rules). |

### Planification des soutenances

| Acceptance criterion | Implementation |
| --- | --- |
| Manager schedules date, duration, room and jury. | `scheduleGraduationFn` (`POST`, `defenses:manage`) with UTC `YYYY-MM-DDTHH:mm` slot, duration 15–240 min, room required. |
| Jury composition is validated. | ≥3 distinct active non-student members; exactly 1 president, exactly 1 supervisor matching project supervisor, ≥1 examiner. |
| Conflicts are prevented. | `findScheduleConflicts` blocks room/jury-member/student-team overlaps (half-open intervals). |
| Planning can be cancelled before evaluations. | `unscheduleGraduationFn` (`POST`, `defenses:manage`) clears schedule/jury and returns to `ready`; blocked when evaluations exist. |

### Évaluation des jurys

| Acceptance criterion | Implementation |
| --- | --- |
| Assigned jury members consult dossier and evaluate. | `getGraduationFn` / `downloadGraduationDocumentFn` enforce graduation access; jury-only users can download only submitted report/presentation. |
| Individual evaluation recorded. | `submitEvaluationFn` (`POST`, `defenses:evaluate` + assigned jury member): score 0–20 and mandatory appreciation, only when `scheduled`. One evaluation per jury member, upsert on resubmission. |
| Evaluation privacy. | Manager sees all evaluations; jury member sees only their own; other actors do not see jury scores. |

### Publication des résultats

| Acceptance criterion | Implementation |
| --- | --- |
| Manager publishes deliberation/results. | `publishGraduationResultsFn` (`POST`, `defenses:publishResults`), only when scheduled and every jury member evaluated; deliberation required. |
| Final result computed server-side. | Average /20 from jury scores; `admitted` if average >= 10 else `rejected`; stores final grade, result, deliberation, publisher, timestamp, status `published`. |
| Results hidden until publication. | Average/result/deliberation exposed only after `published`; list/detail show published outcome. |

UI: `/dashboard/graduations` (`src/routes/dashboard/graduations/index.tsx`),
`/dashboard/graduations/$graduationId` (`src/routes/dashboard/graduations/$graduationId.tsx`).

Tests: `src/graduations/graduations.logic.test.ts`,
`src/graduations/graduations.schemas.test.ts`,
`src/graduations/graduations.service.test.ts`. Details: [module5-report.md](./module5-report.md).
