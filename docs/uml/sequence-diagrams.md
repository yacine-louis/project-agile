# UML — Sequence Diagrams (Module 2)

## 1. US1 — Teacher proposes a subject

```mermaid
sequenceDiagram
    actor T as Teacher
    participant UI as /dashboard/my-subjects
    participant FN as createSubjectFn
    participant AUTH as requirePermission / assertPermission
    participant SVC as createSubject service
    participant DB as SQLite (subjects)

    T->>UI: Fill form (title, description, domain, specialization, supervisor, supervision info, places)
    UI->>FN: POST data (validated by createSubjectSchema)
    FN->>AUTH: requirePermission("subjects:create")
    AUTH-->>FN: actor (teacher/supervisor)
    FN->>SVC: createSubject(db, actor, data)
    SVC->>AUTH: assertPermission(actor, "subjects:create")
    SVC->>DB: INSERT status="pending", published=false, proposed_by=actor.id
    DB-->>SVC: new row id
    SVC->>DB: SELECT proposal + proposer
    DB-->>SVC: row
    SVC-->>FN: { ok: true, subject }
    FN-->>UI: SubjectMutationResult
    UI-->>T: Proposal shown with status "En attente"
```

Unauthorized variants: student/manager → `ForbiddenError` (403); no session →
`UnauthorizedError` (401); invalid/missing/extra field → rejected by
`createSubjectSchema` before the handler.

## 2. US2 — Teacher consults and modifies an own proposal

```mermaid
sequenceDiagram
    actor T as Teacher
    participant UI as /dashboard/my-subjects
    participant FN as updateOwnSubjectFn
    participant SVC as updateOwnSubject service
    participant DB as SQLite (subjects)
    participant PUB as Public catalogue

    T->>UI: Click "Modifier"
    UI->>FN: POST { id, title, description, domain, specialization, keywords, supervisorName, supervisionInfo, availablePlaces }
    FN->>FN: resolve session + requirePermission("subjects:updateOwn")
    FN->>SVC: updateOwnSubject(db, actor, input)
    SVC->>DB: SELECT id, proposed_by WHERE id = ?
    alt proposal missing
        SVC-->>FN: { ok: false, error: "Proposition introuvable." }
    else another owner
        SVC-->>FN: throw ForbiddenError (assertCanManageOwnSubject)
    else owner
        SVC->>DB: UPDATE content fields + status="pending", published=false, clear validation metadata, updated_at=now
        DB-->>SVC: updated row
        SVC->>DB: SELECT refreshed proposal
        SVC-->>FN: { ok: true, subject }
    end
    FN-->>UI: Result
    UI-->>T: Updated proposal, status back to "En attente"
    Note over PUB: Previously published proposal is no longer visible
```

## 3. US3 & US4 — Manager consults, accepts/rejects, publishes

```mermaid
sequenceDiagram
    actor M as PFE Manager
    participant UI as /dashboard/subject-proposals
    participant LIST as listSubmittedSubjectsFn
    participant VAL as validateSubjectFn
    participant PUBFN as setSubjectPublishedFn
    participant SVC as subjects service
    participant DB as SQLite (subjects)

    M->>UI: Open validation page
    UI->>LIST: GET
    LIST->>SVC: listSubmittedSubjects(db, manager)
    SVC->>DB: SELECT all proposals + proposer, validator names
    DB-->>SVC: rows
    SVC-->>LIST: SubjectProposalDTO[]
    LIST-->>UI: proposals with status labels/filters

    M->>UI: Accept or Reject + optional comment
    UI->>VAL: POST { id, decision, comment }
    VAL->>SVC: validateSubject(db, manager, input)
    SVC->>DB: SELECT status WHERE id = ?
    alt status != "pending"
        SVC-->>VAL: { ok: false, error: "déjà traitée" }
    else pending
        SVC->>DB: UPDATE status=decision, validated_by, validated_at, decision_comment, published=false, published_at=null WHERE id AND status="pending"
        SVC->>DB: SELECT refreshed proposal
        SVC-->>VAL: { ok: true, subject }
    end
    VAL-->>UI: Result

    opt decision = accepted
        M->>UI: Publish to catalogue
        UI->>PUBFN: POST { id, published: true }
        PUBFN->>SVC: setSubjectPublished(db, manager, input)
        SVC->>DB: SELECT status
        alt status != "accepted"
            SVC-->>PUBFN: { ok: false, error: "Seule une proposition acceptée..." }
        else accepted
            SVC->>DB: UPDATE published=true, published_at=now WHERE id AND status="accepted"
            SVC-->>PUBFN: { ok: true, subject }
        end
        PUBFN-->>UI: Result
    end
```

## 4. US5 & US6 — Student browses, searches and filters the catalogue

```mermaid
sequenceDiagram
    actor S as Student
    participant UI as /dashboard/catalogue
    participant FN as listPublishedSubjectsFn
    participant SVC as listPublishedSubjects service
    participant DB as SQLite (subjects)
    participant LOGIC as filterCatalog (pure)

    S->>UI: Open catalogue
    UI->>FN: GET
    FN->>FN: resolve session + requirePermission("subjects:readCatalog")
    FN->>SVC: listPublishedSubjects(db, student, emptyFilters)
    SVC->>DB: SELECT ... WHERE status="accepted" AND published=true AND available_places > 0
    DB-->>SVC: visible rows
    SVC->>LOGIC: filterCatalog(visible, emptyFilters)
    SVC->>LOGIC: catalogFilterOptions(visible)
    SVC-->>FN: { subjects, domains, specializations, supervisors }
    FN-->>UI: PublishedCatalog
    UI-->>S: Cards + filter selects

    S->>UI: Type search / choose filters
    UI->>LOGIC: filterCatalog(catalog.subjects, filters)
    LOGIC-->>UI: matching subset (title, keywords, description, domain, specialization, supervisor)
    UI-->>S: Updated result count and cards

    S->>UI: Click "Réinitialiser"
    UI->>UI: setFilters(EMPTY_CATALOG_FILTERS)
    UI->>LOGIC: filterCatalog(catalog.subjects, empty)
    LOGIC-->>UI: all published subjects
```
