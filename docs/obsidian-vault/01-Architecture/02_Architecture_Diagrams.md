---
title: Architecture Diagrams
tags: [diagrams, mermaid, architecture, dataflow]
date_created: 2026-11-01
---

# Architecture Diagrams

## System Components

```mermaid
graph TD
    Browser[HTML / CSS / Vanilla JavaScript]
    Proxy[HTTPS Reverse Proxy / Static Host]
    API[Fastify API / WebSocket]
    Auth[Session, CSRF, RBAC, Ownership Checks]
    DB[(PostgreSQL via Prisma)]
    Redis[(Redis: throttles and short-lived state)]

    Browser -->|HTTPS REST| Proxy
    Browser <-->|WSS Proctor Updates| Proxy
    Proxy --> API
    API --> Auth
    Auth --> DB
    API --> Redis
```

## Attempt and Proctor Event Flow

```mermaid
sequenceDiagram
    actor Student
    participant Browser
    participant API as Fastify API
    participant DB as PostgreSQL
    participant Redis
    actor Staff as Teacher/Admin

    Student->>Browser: Sign in
    Browser->>API: POST /api/auth/login
    API->>DB: Create hashed server-side session
    API-->>Browser: HttpOnly session cookie
    Student->>Browser: Start attempt / save answers
    Browser->>API: POST /api/exams/:examId/start
    Browser->>API: PATCH /api/attempts/:attemptId/answers
    API->>DB: Check status and save answers transactionally
    Browser->>API: POST /api/attempts/:attemptId/submit
    API->>DB: Claim status, grade, hash, finalize atomically
    Browser->>API: POST proctor heartbeat/events
    API->>DB: Record event and attempt state
    Staff->>API: GET /api/exams/:examId/proctor-feed
```

## Related Documents

- [[01_System_Overview]]
- [[03_Database_Schema]]
- [[04_Authentication_And_Security]]
- [[User_Guide_Proctors]]
