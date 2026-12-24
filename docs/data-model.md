# Data Model — Module 2

Source of truth: `src/db/schema.ts` (Drizzle ORM, SQLite via `better-sqlite3`).
Migration: `drizzle/migrations/20261221103113_brown_the_executioner/migration.sql`.

## Entity–Relationship diagram

```mermaid
erDiagram
    USERS ||--o{ SUBJECTS : "propose (proposed_by)"
    USERS |o--o{ SUBJECTS : "validates (validated_by)"

    USERS {
        text id PK
        text email UK
        text password_hash
        text name
        text role "student | teacher | supervisor | responsable"
        integer is_active
        text phone
        text student_number
        text program
        text level
        text department
        text specialty
        integer created_at
    }

    SUBJECTS {
        text id PK
        text title
        text description
        text domain
        text specialization
        text keywords "comma-separated, default ''"
        text supervisor_name
        text supervision_info
        integer available_places "1..20"
        text status "pending | accepted | rejected, default pending"
        integer published "boolean, default false"
        text proposed_by FK "users.id, NOT NULL, ON DELETE CASCADE"
        text validated_by FK "users.id, NULL, ON DELETE SET NULL"
        integer validated_at "timestamp_ms, NULL"
        text decision_comment "NULL"
        integer published_at "timestamp_ms, NULL"
        integer created_at "timestamp_ms, NOT NULL"
        integer updated_at "timestamp_ms, NOT NULL"
    }
```

> `USERS` also owns `SESSIONS` from Module 1 (unchanged); only the two new
> relationships to `SUBJECTS` are shown.

## Table: `subjects`

| Column | SQL type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | `text` PK | no | `crypto.randomUUID()` (Drizzle `$defaultFn`) | Proposal identifier |
| `title` | `text` | no | — | Required, trimmed, max 150 |
| `description` | `text` | no | — | Required, trimmed, max 3000 |
| `domain` | `text` | no | — | Required, trimmed, max 100 |
| `specialization` | `text` | no | — | Required, trimmed, max 100 |
| `keywords` | `text` | no | `''` | Canonical comma-separated list (`"web, pfe"`), de-duplicated case-insensitively on save |
| `supervisor_name` | `text` | no | — | Proposed supervisor, required, max 100 |
| `supervision_info` | `text` | no | — | Required supervision arrangements, max 1000 |
| `available_places` | `integer` | no | — | Required, integer 1–20 |
| `status` | `text` | no | `'pending'` | Enum: `pending`, `accepted`, `rejected` |
| `published` | `integer` (boolean mode) | no | `0` | `true` only via manager publish action on accepted proposal |
| `proposed_by` | `text` FK → `users.id` | no | — | Owner teacher/supervisor; `ON DELETE CASCADE` |
| `validated_by` | `text` FK → `users.id` | yes | `NULL` | Manager who recorded the last decision; `ON DELETE SET NULL` |
| `validated_at` | `integer` (timestamp_ms) | yes | `NULL` | Decision timestamp |
| `decision_comment` | `text` | yes | `NULL` | Optional manager comment (empty input stored as `NULL`) |
| `published_at` | `integer` (timestamp_ms) | yes | `NULL` | Set when published, cleared on unpublish/edit/reset |
| `created_at` | `integer` (timestamp_ms) | no | now | Creation timestamp |
| `updated_at` | `integer` (timestamp_ms) | no | now | Updated on create/edit/validate/publish |

## Relationships & referential actions

- `subjects.proposed_by → users.id` — `NOT NULL`, `ON DELETE CASCADE`: deleting
  an account removes its proposals.
- `subjects.validated_by → users.id` — nullable, `ON DELETE SET NULL`: the
  historical decision metadata (`validated_at`, `decision_comment`) survives
  deletion of the manager account.
- Foreign keys are enabled in `src/db/client.ts` via
  `PRAGMA foreign_keys = ON` (also enabled in tests).

## Derived / stored rules

- **Public visibility** requires all three conditions:
  `status = 'accepted' AND published = true AND available_places > 0`.
  Enforced in `listPublishedSubjects` and mirrored by pure
  `isPubliclyVisible()` in `src/subjects/subjects.logic.ts`.
- **Modification reset**: any owner edit sets `status = 'pending'`,
  `published = false` and clears `validated_by`, `validated_at`,
  `decision_comment`, `published_at`.
- **Decision recording**: validation sets `validated_by`, `validated_at`,
  `decision_comment` and forces `published = false` / `published_at = NULL`.
- **Keywords** are stored as text and exposed as `string[]` in DTOs via
  `normalizeKeywords()`.

## Proposal lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending : Teacher creates proposal
    pending --> accepted : Manager accepts (decision recorded)
    pending --> rejected : Manager rejects (decision recorded)
    accepted --> published : Manager publishes (published = true)
    published --> accepted : Manager unpublishes (published = false)
    published --> pending : Owner edits (status reset, unpublished)
    accepted --> pending : Owner edits (status reset)
    rejected --> pending : Owner edits (status reset)
```

A separate activity/state view is also available in
[uml/state-diagram.md](./uml/state-diagram.md).

---

# Data Model — Module 3 (Équipes, candidatures, affectations)

Source of truth: `src/db/schema.ts`. Migration:
`drizzle/migrations/20261222124544_useful_whistler/migration.sql`
(additive only — no existing table, column or row is modified).

## Entity–Relationship diagram

```mermaid
erDiagram
    USERS ||--o{ TEAMS : "creates (created_by)"
    USERS ||--o| TEAM_MEMBERS : "belongs to"
    TEAMS ||--|{ TEAM_MEMBERS : "has"
    TEAMS ||--o{ TEAM_INVITATIONS : "sends"
    USERS ||--o{ TEAM_INVITATIONS : "receives (invitee_id)"
    TEAMS ||--o{ APPLICATIONS : "submits"
    SUBJECTS ||--o{ APPLICATIONS : "receives"
    TEAMS ||--o| ASSIGNMENTS : "is allocated"
    SUBJECTS ||--o{ ASSIGNMENTS : "allocated to"
    APPLICATIONS ||--o| ASSIGNMENTS : "produces"
    USERS |o--o{ ASSIGNMENTS : "supervises (supervisor_id)"
```

## Tables added

| Table | Columns | Constraints / indexes |
| --- | --- | --- |
| `teams` | `id` PK, `name`, `created_by` → `users.id`, `created_at`, `updated_at` | `created_by` indexed |
| `team_members` | `id` PK, `team_id` → `teams.id` (cascade), `user_id` → `users.id`, `role` (`leader` \| `member`), `joined_at` | **`user_id` UNIQUE** (one team per student), `(team_id, user_id)` UNIQUE |
| `team_invitations` | `id` PK, `team_id` → `teams.id`, `inviter_id` → `users.id`, `invitee_id` → `users.id`, `status` (`pending` \| `accepted` \| `rejected` \| `cancelled`), `created_at`, `responded_at` | partial UNIQUE `team_invitations_pending_unique (team_id, invitee_id) WHERE status = 'pending'` |
| `applications` | `id` PK, `team_id` → `teams.id`, `subject_id` → `subjects.id`, `submitted_by` → `users.id`, `status` (`pending` \| `accepted` \| `rejected`), `message`, `decision_by` → `users.id`, `decision_at`, `decision_comment`, `created_at`, `updated_at` | UNIQUE `applications_team_subject_unique (team_id, subject_id)` |
| `assignments` | `id` PK, `team_id` → `teams.id`, `subject_id` → `subjects.id`, `application_id` → `applications.id`, `supervisor_id` → `users.id` (nullable), `status` (`awaiting_supervisor` \| `active`), `assigned_by` → `users.id`, `assigned_at`, `supervisor_assigned_at`, `created_at`, `updated_at` | **`team_id` UNIQUE**, **`application_id` UNIQUE**, index `assignments_subject_idx (subject_id)` |

`assignments.subject_id` is intentionally **not** unique: a subject with
`available_places > 1` can host several teams. Each accepted application
consumes one place, so a fully allocated subject disappears from the Module 2
catalogue automatically.

## Invariants enforced

* One team per student → `team_members.user_id` UNIQUE.
* One pending invitation per (team, invitee) → partial unique index.
* One application per (team, subject) → unique index.
* One assignment per team and per application → unique indexes.
* `subjects.available_places` is decremented in the same transaction that
  creates the assignment, so places can never be over-allocated.

## Backward compatibility

The migration only issues `CREATE TABLE` / `CREATE INDEX` statements. Existing
`users`, `sessions` and `subjects` rows and relationships are untouched.

---

# Data Model — Module 4 (Suivi et encadrement des PFE)

Source of truth: `src/db/schema.ts`. Migration:
`drizzle/migrations/20261222153000_silent_horizon/migration.sql`
(additive only — existing tables and rows are untouched). A "project" is a
Module 3 `assignments` row (`projectId === assignments.id`).

## Entity–Relationship diagram

```mermaid
erDiagram
    ASSIGNMENTS ||--o{ PROJECT_MILESTONES : "tracks"
    ASSIGNMENTS ||--o{ PROJECT_DOCUMENTS : "stores versions"
    PROJECT_MILESTONES |o--o{ PROJECT_DOCUMENTS : "groups"
    ASSIGNMENTS ||--o{ PROJECT_MEETINGS : "schedules"
    ASSIGNMENTS ||--o{ PROJECT_COMMENTS : "collects"
    PROJECT_DOCUMENTS |o--o{ PROJECT_COMMENTS : "referenced by"
```

## Tables added

| Table | Columns | Constraints / indexes |
| --- | --- | --- |
| `project_milestones` | `id` PK, `assignment_id` → `assignments.id` (cascade), `title`, `description`, `due_at`, `status` (`not_started` \| `in_progress` \| `completed`), `position`, `created_by` → `users.id`, `created_at`, `updated_at` | index `project_milestones_assignment_idx (assignment_id)` |
| `project_documents` | `id` PK, `assignment_id` → `assignments.id` (cascade), `milestone_id` → `project_milestones.id` (set null), `deliverable_type` (`report` \| `technical` \| `presentation` \| `other`), `title`, `version`, `file_name`, `mime_type`, `file_size`, `storage_key`, `uploaded_by` → `users.id`, `created_at`, `review_status` (`pending` \| `accepted` \| `revision_requested`), `reviewed_by` → `users.id` (set null), `reviewed_at`, `review_comment` | UNIQUE `project_documents_version_unique (assignment_id, deliverable_type, version)`, index `project_documents_assignment_idx (assignment_id)` |
| `project_meetings` | `id` PK, `assignment_id` → `assignments.id` (cascade), `requested_by` → `users.id`, `requested_at`, `proposed_at`, `agenda`, `location`, `status` (`pending` \| `accepted` \| `declined` \| `completed`), `decided_by` → `users.id` (set null), `decided_at`, `response_note` | index `project_meetings_assignment_idx (assignment_id)` |
| `project_comments` | `id` PK, `assignment_id` → `assignments.id` (cascade), `author_id` → `users.id`, `document_id` → `project_documents.id` (set null), `body`, `addressed` (boolean), `addressed_by_id` → `users.id` (set null), `addressed_at`, `created_at` | index `project_comments_assignment_idx (assignment_id)` |

## Storage & invariants

* Deliverable bytes are stored on disk under `UPLOAD_DIR` (default `./uploads`,
  relative key `<assignmentId>/<documentId>-<sanitizedFileName>`).
* Each upload is immutable; version numbers increment per
  `(assignment_id, deliverable_type)`.
* Deleting a milestone sets `project_documents.milestone_id = NULL` so document
  history is preserved.
* Review decisions (`accepted` / `revision_requested`) and comment
  acknowledgements (`addressed = true`) are one-way per record.

---

# Data Model — Module 5 (Gestion des soutenances)

Source of truth: `src/db/schema.ts`. Migration:
`drizzle/migrations/20261223100000_graduation_module5/migration.sql`
(additive). A graduation is owned by a Module 3 assignment (`projectId === assignments.id`).

## Entity–Relationship diagram

```mermaid
erDiagram
    ASSIGNMENTS ||--o| GRADUATIONS : "defends"
    GRADUATIONS ||--o{ GRADUATION_JURY_MEMBERS : "has jury"
    GRADUATIONS ||--o{ GRADUATION_EVALUATIONS : "receives"
    GRADUATION_JURY_MEMBERS ||--o| GRADUATION_EVALUATIONS : "submits"
    PROJECT_DOCUMENTS |o--o{ GRADUATIONS : "report/presentation"
```

## Tables added

| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `graduations` | `id` PK, `assignment_id` → `assignments.id` (cascade, unique), `status` (`draft`/`submitted`/`correction_requested`/`ready`/`scheduled`/`published`), dossier refs `report_document_id`/`presentation_document_id` → `project_documents.id` (set null), repo/Jira/notes, submission/verification fields, `scheduled_at`, `duration_minutes`, `room`, `deliberation`, `final_grade`, `result` (`admitted`/`rejected`), `published_by`/`published_at`, timestamps | unique `graduations_assignment_unique`; indexes by assignment/status/scheduled |
| `graduation_jury_members` | `id` PK, `graduation_id` → `graduations.id` (cascade), `user_id` → `users.id` (cascade), `role` (`president`/`supervisor`/`examiner`), `created_at` | unique member per graduation; unique president per graduation; unique supervisor per graduation |
| `graduation_evaluations` | `id` PK, `graduation_id` → `graduations.id` (cascade), `jury_member_id` → `graduation_jury_members.id` (cascade), `score` (0–20), `appreciation`, `submitted_at`, `updated_at` | unique evaluation per jury member |

## Invariants

- Graduation row is lazily created for an accessible assigned project.
- Dossier submission requires accepted report+presentation versions from the same project and no non-accepted deliverables pending review.
- Jury must contain >=3 distinct active non-student members, exactly 1 president, exactly 1 supervisor matching the project supervisor, >=1 examiner.
- Scheduling conflicts are blocked for room, jury member, or same student team (half-open intervals).
- One evaluation per jury member; resubmission updates score/appreciation. Publication requires all jury evaluations + deliberation; result is computed server-side (`average >= 10 => admitted`).
- Result/average/deliberation are visible only after publication.
