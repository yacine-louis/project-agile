# UML — Class Diagram (Module 2)

```mermaid
classDiagram
    direction LR

    class User {
        +string id
        +string email
        +string name
        +Role role
        +boolean isActive
    }

    class SubjectProposal {
        +string id
        +string title
        +string description
        +string domain
        +string specialization
        +string[] keywords
        +string supervisorName
        +string supervisionInfo
        +int availablePlaces
        +SubjectStatus status
        +boolean published
        +string proposedBy
        +string validatedBy
        +Date validatedAt
        +string decisionComment
        +Date publishedAt
        +Date createdAt
        +Date updatedAt
    }

    class SubjectProposalDTO {
        <<DTO>>
        +string id
        +string title
        +string description
        +string domain
        +string specialization
        +string[] keywords
        +string supervisorName
        +string supervisionInfo
        +int availablePlaces
        +SubjectStatus status
        +boolean published
        +string proposerName
        +string proposerEmail
        +string validatorName
        +string validatedAt
        +string decisionComment
        +string publishedAt
        +string createdAt
        +string updatedAt
    }

    class PublishedSubjectDTO {
        <<DTO>>
        +string id
        +string title
        +string description
        +string domain
        +string specialization
        +string[] keywords
        +string supervisorName
        +string supervisionInfo
        +int availablePlaces
        +string publishedAt
        +string createdAt
    }

    class PublishedCatalog {
        <<DTO>>
        +PublishedSubjectDTO[] subjects
        +string[] domains
        +string[] specializations
        +string[] supervisors
    }

    class CreateSubjectSchema {
        <<valibot strict object>>
        +string title
        +string description
        +string domain
        +string specialization
        +string keywords
        +string supervisorName
        +string supervisionInfo
        +number availablePlaces
    }

    class UpdateSubjectSchema {
        <<valibot strict object>>
        +string id
        +string title
        +string description
        +string domain
        +string specialization
        +string keywords
        +string supervisorName
        +string supervisionInfo
        +number availablePlaces
    }

    class ValidateSubjectSchema {
        <<valibot strict object>>
        +string id
        +string decision
        +string comment
    }

    class PublishSubjectSchema {
        <<valibot strict object>>
        +string id
        +boolean published
    }

    class SubjectsService {
        <<server module>>
        +createSubject(db, actor, input) SubjectMutationResult
        +listOwnSubjects(db, actor) SubjectProposalDTO[]
        +updateOwnSubject(db, actor, input) SubjectMutationResult
        +listSubmittedSubjects(db, actor) SubjectProposalDTO[]
        +validateSubject(db, actor, input) SubjectMutationResult
        +setSubjectPublished(db, actor, input) SubjectMutationResult
        +listPublishedSubjects(db, actor, filters) PublishedCatalog
    }

    class SubjectLogic {
        <<pure module>>
        +normalizeKeywords(input) string[]
        +formatKeywords(input) string
        +isPubliclyVisible(subject) boolean
        +validationResetPatch() Patch
        +canValidateProposal(status) boolean
        +canPublishProposal(status) boolean
        +filterCatalog(subjects, filters) T[]
        +catalogFilterOptions(subjects) Options
        +hasActiveFilters(filters) boolean
    }

    class SubjectFunctions {
        <<server functions>>
        +createSubjectFn(input) SubjectMutationResult
        +listOwnSubjectsFn() SubjectProposalDTO[]
        +updateOwnSubjectFn(input) SubjectMutationResult
        +listSubmittedSubjectsFn() SubjectProposalDTO[]
        +validateSubjectFn(input) SubjectMutationResult
        +setSubjectPublishedFn(input) SubjectMutationResult
        +listPublishedSubjectsFn() PublishedCatalog
    }

    class Authorize {
        <<server module>>
        +assertPermission(user, permission) User
        +assertCanManageOwnSubject(user, ownerId) void
        +requirePermission(permission) User
        +UnauthorizedError
        +ForbiddenError
    }

    class SubjectMutationResult {
        <<union>>
        +boolean ok
        +SubjectProposalDTO subject
        +string error
    }

    User "1" --> "0..*" SubjectProposal : proposes
    User "0..1" --> "0..*" SubjectProposal : validates
    SubjectProposal --> SubjectProposalDTO : maps to
    SubjectProposalDTO --> PublishedSubjectDTO : public projection
    PublishedSubjectDTO --> PublishedCatalog : contains
    CreateSubjectSchema --> SubjectFunctions : validates input of createSubjectFn
    UpdateSubjectSchema --> SubjectFunctions : validates input of updateOwnSubjectFn
    ValidateSubjectSchema --> SubjectFunctions : validates input of validateSubjectFn
    PublishSubjectSchema --> SubjectFunctions : validates input of setSubjectPublishedFn
    SubjectFunctions --> Authorize : checks session/permission
    SubjectFunctions --> SubjectsService : delegates
    SubjectsService --> SubjectLogic : uses rules
    SubjectsService --> Authorize : ownership/permission assertions
    Authorize --> User : principal
    SubjectsService --> SubjectProposalDTO : returns in result
    SubjectMutationResult --> SubjectProposalDTO
```
