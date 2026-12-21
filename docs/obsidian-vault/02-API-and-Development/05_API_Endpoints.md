---
title: API Endpoints Reference
tags: [api, rest, routes, endpoints, developer]
date_created: 2026-11-01
---

# API Endpoints Reference

Base path: `/api`. Protected endpoints use the server-side session cookie. Unsafe browser requests require the CSRF token returned by `GET /api/auth/csrf`. Route handlers enforce role, ownership, and student-attempt checks.

## Authentication and Profile

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/auth/student-sections` | List sections for registration. |
| POST | `/auth/register` | Register a student or pending teacher. |
| POST | `/auth/login` | Start a session; requires email and password, and MFA code when enabled. |
| GET | `/auth/me` | Return the current session user. |
| GET | `/auth/csrf` | Issue/return CSRF token. |
| POST | `/auth/logout` | Revoke current session and clear cookie. |
| POST | `/auth/mfa/setup` | Start TOTP enrollment with the current `password` and, when MFA is already enabled, the current `mfaCode`. |
| POST | `/auth/mfa/verify` | Confirm enrollment using the new authenticator's `code` in the same session within five minutes. |
| POST | `/auth/mfa/disable` | Disable MFA with the current `password` and `mfaCode`. |
| GET / PATCH | `/profile` | Read or update the current user's profile. |
| POST | `/profile/change-password` | Change password and rotate current session. |

## Exams, Questions, and Attempts

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/exams` | List accessible exams / create an exam. |
| PATCH / DELETE | `/exams/:id` | Update or delete an owned exam (admins can manage all). |
| POST | `/exams/:id/publish` | Publish an exam. |
| PUT | `/exams/:id/schedules/:sectionId` | Schedule a weekly test (`startAt`, `durationMinutes`) or mock (`startAt`, optional `endAt`, `durationMinutes`, `mockNumber`) for one student section; saving again changes its dates. Mocks unlock in `mockNumber` order per section and subject. |
| DELETE | `/exams/:id/schedules/:sectionId` | Remove a section's schedule; refused once any student in that section has started. |
| PATCH | `/exams/:id/schedules/:sectionId/answers` | Mocks only: `{ released: true or false }` shows or hides correct answers for that section. |
| GET / POST | `/exams/:examId/questions` | List or add exam questions for authorized staff. |
| PATCH / DELETE | `/questions/:id` | Update or delete a question. |
| POST | `/exams/:examId/start` | Start or resume a student attempt. |
| GET | `/attempts/mine` | List the current student's attempts. |
| PATCH | `/attempts/:attemptId/answers` | Save answers while the attempt is in progress. |
| POST | `/attempts/:attemptId/submit` | Submit and finalize an attempt. |
| GET | `/exams/:examId/attempts` | List attempts for an exam owner or admin. |
| PATCH | `/exams/:examId/attempts/:attemptId/questions/:questionId/marks` | Exam owner or admin awards marks (`{ "marks": n }`) to a submitted written answer; the score is recalculated. |
| GET | `/exams/:examId/review` | Read answers/remarks when review access is enabled. |
| PATCH | `/exams/:examId/review-settings` | Change exam review settings. |

## Groups and Users

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/groups` | List groups / create a group. |
| GET | `/groups/mine` | List the current student's groups. |
| PATCH / DELETE | `/groups/:id` | Update or delete an owned group (admins can manage all). |
| PUT | `/groups/:id/allowed-students` | Manage group allowlist. |
| PUT | `/groups/:id/exams` | Assign exams to a group. |
| POST | `/groups/:id/enrollments` | Add a group enrollment. |
| PATCH | `/groups/:groupId/enrollments/:enrollmentId` | Update an enrollment. |
| POST | `/groups/join` | Join/request to join a group. |
| GET / POST | `/users` | List users / create a user (creation is admin-only). |
| PATCH / DELETE | `/users/:id` | Update or delete a user (admin-only). |
| POST | `/users/:id/reset-password`, `/users/:id/approve`, `/users/:id/force-logout` | Admin user actions. |
| POST | `/users/:id/reset-login` | Admin-only removal of a student's login-attempt counters; action is audited. |
| POST | `/users/bulk` | Admin bulk user creation. |
| GET / POST / PATCH / DELETE | `/users/sections` and `/users/sections/:id` | Manage student sections. |

## Proctoring, Audit, Branding, and Webhooks

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/attempts/:attemptId/proctor-heartbeat` | Record a student heartbeat. |
| POST | `/attempts/:attemptId/proctor-events` | Record a proctoring event. |
| GET | `/proctor-feed`, `/exams/:examId/proctor-feed` | Read active proctoring feeds (authorized staff). |
| GET | `/audit-logs` | Read audit events (authorized staff). |
| GET / PATCH | `/branding` | Read public branding / update branding (authorized staff). |
| GET / POST / DELETE | `/webhooks`, `/webhooks/:id` | Manage outbound webhook configuration (authorized staff). |
| POST | `/webhooks/incoming` | Receive incoming webhook callbacks. |
| GET | `/health` | Health endpoint. |

See route source in `backend/src/routes/` for request schemas and response shapes. This reference summarizes implemented paths; it is not a substitute for API integration tests.

## Related Documents

- [[01_System_Overview]]
- [[04_Authentication_And_Security]]
- [[06_Developer_Setup_Guide]]
