# Bright Academy Backend Implementation Plan

## Phase 1: Foundation

Status: implemented and running locally.

- Fastify API app
- Prisma/PostgreSQL schema
- Redis connection for sessions, rate limits, live presence
- Cookie-based session auth
- Argon2id password hashing
- Role middleware
- Audit logging helper
- Exam/question/attempt/review/proctor route skeletons

## Phase 2: Frontend API Migration

Status: primary flows migrated to API calls.

- Login/register/profile
- Teacher exam CRUD
- Question folders and question CRUD
- Student available exams
- Attempt start/autosave/submit
- Review view

## Phase 3: Live Proctor

- Student WebSocket heartbeat
- Violation event API
- Admin proctor feed per exam
- Redis room/presence tracking
- Force logout/revoke attempt

## Phase 4: Hardening

- CSRF token endpoint and frontend token bridge
- Permission tests for every route
- Load test with 500 simulated users
- Database backup scripts
- Production Docker/Nginx deployment

## Security Rules

- Never send `correctKeys` during active exam attempts.
- Never grade on the client.
- Never trust browser timers.
- Only server attempts/submissions are authoritative.
- Every admin mutation must create an audit log.
- Every object access must check role and ownership.
