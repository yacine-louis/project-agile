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
