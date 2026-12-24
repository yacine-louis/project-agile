# Module 5 — Gestion des soutenances (implementation report)

## Scope

Module 5 implements the graduation / defense workflow on top of Modules 1–4:

- final dossier submission (accepted Module 4 report + presentation versions, optional repo/Jira links, notes);
- manager dossier verification (verify or request correction with mandatory comment);
- scheduling (date/time, room, duration) and jury composition;
- jury consultation and individual evaluations;
- deliberation and publication of final results.

All new code, routes, DB tables and DTOs use the **`graduation`** naming. Existing RBAC permission IDs were kept as `defenses:*` to preserve the Module 1 permission matrix and tests.

## Delivered features

### 1. Final dossier (dépôt & vérification)

- A graduation row is created lazily per Module 3 assignment (`projectId = assignments.id`).
- Student team members submit the dossier by selecting:
  - one accepted Module 4 `report` version;
  - one accepted Module 4 `presentation` version;
  - optional `repositoryUrl`, `jiraBoardUrl`, `notes`.
- Submission is allowed only for the owning team, when a supervisor is assigned, when both selected documents are accepted versions of the same project and of the expected type, and when there are no non-accepted project deliverables pending review.
- PFE manager can:
  - verify the dossier (`submitted`/`correction_requested` → `ready`);
  - request correction (`submitted`/`correction_requested` → `correction_requested`) with a mandatory comment.
- After verification, the dossier is frozen until a correction cycle is requested.

### 2. Planning & jury

- Manager schedules a `ready` (or already `scheduled`) graduation with:
  - `scheduledAt` (`YYYY-MM-DDTHH:mm`, interpreted as UTC, same convention as Module 4 meetings),
  - `durationMinutes` (15–240),
  - `room`,
  - jury members.
- Jury composition rules:
  - at least 3 distinct active non-student members;
  - exactly 1 `president`;
  - exactly 1 `supervisor` and it must be the project's assigned supervisor;
  - at least 1 `examiner`.
- Conflict detection blocks overlaps (half-open intervals) for:
  - same room;
  - same jury member;
  - same student team.
- Manager can unschedule a scheduled graduation (clears jury/schedule, returns to `ready`) only when no evaluations exist.
- Rescheduling is blocked once evaluations exist.

### 3. Jury consultation & evaluations

- Jury members and project actors can access the graduation detail according to ownership rules.
- Document download is restricted:
  - project member/supervisor/manager: accessible project documents;
  - jury-only actor: only the submitted dossier report/presentation.
- Each assigned jury member can submit one evaluation for a `scheduled` graduation:
  - score `/20` (0–20),
  - mandatory appreciation.
- Evaluations are upserted per jury member (resubmission updates score/appreciation, keeps original submission timestamp).
- Visibility: manager sees all evaluations; each jury member sees only their own; students/supervisors who are not the evaluating jury author do not see jury scores.

### 4. Publication des résultats

- Manager publishes results only when:
  - graduation is `scheduled`;
  - every assigned jury member has submitted an evaluation;
  - deliberation is provided.
- Server computes final result:
  - `averageScore` = rounded average of jury scores (/20);
  - `result = admitted` when average >= 10, else `rejected`.
- Publication stores `finalGrade`, `result`, `deliberation`, `publishedBy`, `publishedAt`, status `published`.
- Before publication, result/average/deliberation are hidden. After publication, they are visible on list/detail pages to authorized actors.

## Data model

Migration: `drizzle/migrations/20261223100000_graduation_module5/migration.sql` (additive).

- `graduations` — one row per assignment (`assignment_id` unique): dossier refs (`report_document_id`, `presentation_document_id`), links/notes, submission/verification fields, schedule (`scheduled_at`, `duration_minutes`, `room`), deliberation/result/publication fields, timestamps.
- `graduation_jury_members` — jury composition (`graduation_id`, `user_id`, `role`), unique member per graduation, unique president/supervisor roles per graduation.
- `graduation_evaluations` — one evaluation per jury member (`graduation_id`, `jury_member_id`, score, appreciation, timestamps).

## API / code map

```
src/graduations/
  graduation.constants.ts      # statuses/roles/limits/labels/DTOs
  graduations.logic.ts         # pure rules (dossier, conflicts, jury, result)
  graduations.schemas.ts       # strict Valibot inputs
  graduations.service.server.ts# RBAC + ownership + transactions
  graduations.functions.ts     # TanStack Start server functions
  graduations.logic.test.ts
  graduations.schemas.test.ts
  graduations.service.test.ts
src/routes/dashboard/graduations/
  index.tsx                    # accessible graduations list
  $graduationId.tsx            # dossier/schedule/jury/evaluation/publication UI
```

Server functions:
`listGraduationsFn`, `getGraduationFn`, `submitFinalDossierFn`, `verifyDossierFn`,
`scheduleGraduationFn`, `unscheduleGraduationFn`, `submitEvaluationFn`,
`publishGraduationResultsFn`, `downloadGraduationDocumentFn`.

## Authorization notes

- Existing permission IDs reused: `defenses:submitFinalOwn`, `defenses:manage`, `defenses:evaluate`, `defenses:publishResults`.
- Ownership is enforced server-side (`canAccessGraduation` / `assertCanAccessGraduation` / `assertCanEvaluateGraduation`).
- Current matrix means `responsable` can manage/publish but does not have `defenses:evaluate`; a manager placed on a jury cannot submit a jury evaluation unless role/permissions are adjusted.

## Verification

- `pnpm test` — passing (18 files, 204 tests).
- `$env:DATABASE_URL="./dev.db"; pnpm build` — passing (`vite build && tsc --noEmit`).
