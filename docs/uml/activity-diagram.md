# UML — Activity Diagram (End-to-End Workflow)

```mermaid
flowchart TD
    Start([Start]) --> Role{Authenticated user role}

    Role -->|Teacher / Supervisor| ActMenu[Open "Mes propositions"]
    Role -->|PFE Manager| MgrMenu[Open "Validation des sujets"]
    Role -->|Student| StuMenu[Open "Catalogue des sujets"]
    Role -->|Anonymous| Login[Redirect to /login] --> End([End])

    %% Teacher / Supervisor flow
    ActMenu --> ActChoice{Action}
    ActChoice -->|New proposal| ActForm[Fill required fields:<br/>title, description, domain, specialization,<br/>supervisor name, supervision info, places]
    ActForm --> ActValid{Schema valid?}
    ActValid -->|No| ActError[Show validation error] --> ActForm
    ActValid -->|Yes| ActSave[INSERT with status=pending, published=false]
    ActSave --> ActList[Display own proposals with status]

    ActChoice -->|Edit own proposal| ActEdit{Owning teacher?}
    ActEdit -->|No| Deny[403 Forbidden]
    ActEdit -->|Yes| ActEditForm[Modify permitted fields] --> ActReset[Save + status=pending,<br/>unpublished, decision cleared] --> ActList

    ActList --> End

    %% Manager flow
    MgrMenu --> MgrList[List all submitted proposals<br/>with status badges and filters]
    MgrList --> MgrCheck{Proposal status}
    MgrCheck -->|Pending| MgrDecision{Accept or Reject?}
    MgrDecision -->|Accept| MgrAccept[Record decision<br/>status=accepted, validatedBy/At/comment]
    MgrDecision -->|Reject| MgrReject[Record decision<br/>status=rejected, unpublished]
    MgrReject --> MgrNotVisible[Never shown in student catalogue] --> End

    MgrAccept --> MgrPublish{Publish?}
    MgrPublish -->|No| MgrHidden[Accepted, not published<br/>not visible to students] --> End
    MgrPublish -->|Yes| MgrPublished[published=true, publishedAt=now<br/>visible if availablePlaces > 0] --> End

    MgrCheck -->|Accepted| MgrPublish
    MgrCheck -->|Rejected| MgrReadOnly[No further validation action] --> End

    %% Student flow
    StuMenu --> CatQuery[Query accepted + published + places > 0]
    CatQuery --> CatDisplay[Display catalogue cards and filter options]
    CatDisplay --> StuFilter{Search / filter / reset?}
    StuFilter -->|Search title or keywords| CatFilter[Apply filterCatalog in memory]
    StuFilter -->|Filter domain / specialization / supervisor| CatFilter
    StuFilter -->|Reset| CatReset[Clear all filters]
    CatFilter --> StuResults[Display matching results or empty state]
    CatReset --> StuResults
    StuResults --> StuMore{More actions?}
    StuMore -->|Yes| StuFilter
    StuMore -->|No| End
```
