# UML — Use Case Diagram (Module 2)

Mermaid has no dedicated use-case diagram type, so this view uses a flowchart
with actor nodes (`((...))`) linked to use-case ovals (`([...])`) and
`«include»` / `«extend»` relationships.

```mermaid
flowchart LR
    Teacher(("Teacher / Supervisor"))
    Manager(("PFE Manager (responsable)"))
    Student(("Student"))

    subgraph S1["Subject proposal management (teacher/supervisor)"]
        UC1(["Propose a PFE subject (US1)"])
        UC2(["Consult own proposals (US2)"])
        UC3(["Modify own proposal (US2)"])
        UC4(["Fill required fields: title, description, domain, specialization, supervision info, places"])
        UC5(["Reset validation status to pending after edit"])
    end

    subgraph S2["Validation and publication (PFE manager)"]
        UC6(["Consult submitted proposals (US3)"])
        UC7(["View complete details and status (US3)"])
        UC8(["Accept pending proposal (US4)"])
        UC9(["Reject pending proposal (US4)"])
        UC10(["Record decision (US4)"])
        UC11(["Publish accepted proposal (US4/US5)"])
        UC12(["Unpublish accepted proposal"])
    end

    subgraph S3["Public catalogue (student)"]
        UC13(["Browse published subjects (US5)"])
        UC14(["Search by title / keywords (US6)"])
        UC15(["Filter by domain, specialization or supervisor (US6)"])
        UC16(["Reset filters (US6)"])
    end

    Teacher --> UC1
    Teacher --> UC2
    Teacher --> UC3

    UC1 -.->|include| UC4
    UC3 -.->|include| UC5
    UC3 -.->|include| UC4

    Manager --> UC6
    Manager --> UC8
    Manager --> UC9
    Manager --> UC11
    Manager --> UC12

    UC6 -.->|include| UC7
    UC8 -.->|include| UC10
    UC9 -.->|include| UC10

    Student --> UC13
    Student --> UC14
    Student --> UC15
    Student --> UC16

    UC13 -.->|include| UC7
    UC14 -.->|extend| UC13
    UC15 -.->|extend| UC13
    UC16 -.->|extend| UC13

    UC8 -.->|"accepted proposal eligible for"| UC11
    UC9 -.->|"rejected proposal never visible"| UC13
```

## Actor responsibilities

| Actor | Use cases |
| --- | --- |
| Teacher / Supervisor | US1 (propose), US2 (consult own / modify own) |
| PFE Manager (`responsable`) | US3 (consult all), US4 (accept/reject, record decision), publish/unpublish accepted proposals |
| Student | US5 (browse published catalogue), US6 (search, filter, reset) |

## Access rules

- Student → no access to US1–US4 endpoints (403).
- Teacher/Supervisor → no access to US3/US4 management or publishing (403);
  US2 ownership rule forbids editing another teacher's proposal (403).
- PFE Manager → cannot create/edit proposals via US1/US2 endpoints (403);
  validates and publishes using US3/US4.
- Unauthenticated caller → 401 on every endpoint.
