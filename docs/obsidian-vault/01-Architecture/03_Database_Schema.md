---
title: Database Schema
tags: [database, postgresql, prisma, schema, er-diagram]
date_created: 2026-11-01
---

# Database Schema

The live schema is defined by Prisma in `backend/prisma/schema.prisma` and targets PostgreSQL. This summary reflects the current model names and key relationships.

## Main Relationships

```mermaid
erDiagram
    USER ||--o| STUDENT_PROFILE : has
    USER ||--o| TEACHER_PROFILE : has
    USER ||--o{ SESSION : owns
    USER ||--o{ EXAM_ATTEMPT : takes
    USER ||--o{ GROUP_ENROLLMENT : joins
    USER ||--o{ AUDIT_LOG : acts
    USER ||--o{ EXAM : creates
    EXAM ||--o{ QUESTION : contains
    EXAM ||--o{ EXAM_ATTEMPT : receives
    EXAM_GROUP ||--o{ EXAM : assigns
    EXAM_ATTEMPT ||--o{ ATTEMPT_ANSWER : records
    EXAM_ATTEMPT ||--o{ PROCTOR_EVENT : records
    QUESTION ||--o{ ATTEMPT_ANSWER : answered
    EXAM_GROUP ||--o{ GROUP_ENROLLMENT : contains
    EXAM_GROUP ||--o{ GROUP_ALLOWED_STUDENT : allows

    USER {
        string id PK
        string email UK
        string passwordHash
        enum role
        enum status
        string name
        boolean mfaEnabled
    }
    EXAM {
        string id PK
        string createdById FK
        string title
        enum status
        datetime startAt
        datetime endAt
        boolean reviewEnabled
    }
    EXAM_ATTEMPT {
        string id PK
        string userId FK
        string examId FK
        enum status
        float score
        string submissionHash
        datetime submittedAt
    }
    QUESTION {
        string id PK
        string examId FK
        enum type
        json options
        string[] correctKeys
    }
```

## Important Models

- **User and profiles:** `User`, `StudentProfile`, `TeacherProfile`, `StudentSection`; user roles are `STUDENT`, `TEACHER`, `ADMIN`, and `SUPER_ADMIN`.
- **Sessions:** `Session` stores a hash of the browser token, expiry, and revocation time.
- **Exams:** `Exam` records its `createdById`, schedule, publication status, and review/timer settings. `Question` stores supported question types, JSON options, correct keys, and remarks.
- **Attempts:** `ExamAttempt` is unique per exam/student. `AttemptAnswer` is unique per attempt/question. Final attempts store score and submission hash.
- **Groups:** `ExamGroup`, `GroupEnrollment`, and `GroupAllowedStudent` provide controlled access and exam assignment.
- **Operations:** `ProctorEvent`, `AuditLog`, and `BrandSetting` store monitoring events, admin audit entries, and branding/webhook configuration.

Enums and indexes are maintained in the Prisma schema. Apply the checked-in migrations with `npm run prisma:deploy` before starting a new deployment.

## Related Documents

- [[01_System_Overview]]
- [[04_Authentication_And_Security]]
- [[05_API_Endpoints]]
- [[User_Guide_Admins]]
