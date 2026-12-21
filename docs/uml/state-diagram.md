# UML — State Machine Diagram (Subject Proposal)

States: `pending`, `accepted`, `rejected` (validation status) combined with the
`published` boolean and `availablePlaces > 0` for public visibility.

```mermaid
stateDiagram-v2
    [*] --> pending : createSubject (status=pending, published=false)

    state pending {
        [*] --> AwaitingReview
        AwaitingReview : Not visible in student catalogue
    }

    pending --> accepted : validateSubject(decision=accepted)\nvalidatedBy/validatedAt/comment recorded
    pending --> rejected : validateSubject(decision=rejected)\nvalidatedBy/validatedAt/comment recorded

    accepted --> published : setSubjectPublished(published=true)\npublishedAt=now
    published --> accepted : setSubjectPublished(published=false)\npublishedAt=null

    published --> pending : updateOwnSubject by owner\nstatus reset + unpublish + clear decision
    accepted --> pending : updateOwnSubject by owner\nstatus reset + clear decision
    rejected --> pending : updateOwnSubject by owner\nstatus reset + clear decision

    pending --> pending : updateOwnSubject by owner\ncontent saved, still pending

    state published {
        [*] --> Visible
        Visible : Visible in catalogue when availablePlaces > 0
    }

    accepted --> accepted_hidden : not published\n(accepted but invisible)
    accepted_hidden : Accepted, not yet published

    rejected --> rejected_hidden : never publishable\nnot visible in catalogue

    accepted : Accepted (eligible for publication)
    rejected : Rejected (decision recorded, unpublished)
```

## Visibility invariant

```mermaid
flowchart LR
    A["Proposal row"] --> B{"status = accepted?"}
    B -- No --> H["Hidden from public catalogue"]
    B -- Yes --> C{"published = true?"}
    C -- No --> H
    C -- Yes --> D{"availablePlaces > 0?"}
    D -- No --> H
    D -- Yes --> V["Shown to students"]
```

## Guard conditions

| Transition | Guard | On violation |
| --- | --- | --- |
| `pending → accepted/rejected` | `status === "pending"` | `{ ok: false, error: "Cette proposition a déjà été traitée..." }` |
| `accepted → published` | `status === "accepted"` | `{ ok: false, error: "Seule une proposition acceptée peut être publiée..." }` |
| any → `pending` on edit | actor has `subjects:updateOwn` and owns proposal | `ForbiddenError` (403) |
| create → `pending` | actor has `subjects:create` | `ForbiddenError` / `UnauthorizedError` |
