# Focused review: performance changes and attempt-detail authorization

**Scope:** The recent lightweight exam-list response, submitted-attempt summary/detail split, and smaller proctor-feed response. Reviewed using the `testing-implementation` and `authorization-implementation` skill checklists.

**Review type:** Static code and test review. The Playwright suite was not executed because `E2E_DATABASE_URL` is not configured; `backend/playwright.config.js` intentionally refuses a non-dedicated database. No security vulnerability was confirmed by this review.

## Architecture and behavior reviewed

- `GET /api/exams/:examId/attempts` returns submitted-attempt summaries.
- `GET /api/exams/:examId/attempts/:attemptId` loads one submitted attempt, its answers, the exam questions, and its proctor events for the review modal.
- `js/admin/grades.js` loads the summaries; `js/admin/attempt-review.js` calls `BrightAPI.getExamAttempt` when Review is opened.
- `/api/proctor-feed` and `/api/exams/:examId/proctor-feed` return active session cards with five recent events. Admin polling is guarded against overlapping `renderProctor` runs.
- `backend/e2e/student-exam.spec.js` covers the student attempt flow and now checks the staff summary/detail payload shapes.

## Findings

### T1 — No negative authorization coverage for attempt details

**Importance:** 8/10 · **Severity:** Medium test gap · **CWE:** CWE-862 (Missing Authorization) as a risk category; not a confirmed flaw.

**Evidence:** `backend/src/routes/attemptRoutes.js:206-220` guards the detail route with `requireTeacherOrAdmin()`, calls `assertTeacherOwnsExam`, and scopes `findFirst` by both `attemptId` and `examId`. Current coverage in `backend/e2e/student-exam.spec.js:66-84` checks only the owning teacher’s successful summary and detail requests.

**Why it matters:** A future refactor could remove the role, ownership, or exam-to-attempt binding while the happy-path test still passes. The route returns student answers, correct answers, and proctor history, so those checks need direct regression coverage.

**Remediation:** Extend the attempt E2E case to assert that an unauthenticated request and a student request cannot fetch the detail (expect the application’s current auth denial status), that a teacher cannot read another teacher’s exam/attempt, and that an attempt ID paired with the wrong exam ID returns not found. Seed a second teacher-owned exam/attempt in the isolated E2E fixture for the cross-owner case. Keep the existing successful owner case.

### T2 — New summary/detail and proctor payload contracts lack full regression coverage

**Importance:** 7/10 · **Severity:** Medium test gap.

**Evidence:** `backend/e2e/student-exam.spec.js:69-83` checks that summary records omit answers, events, and questions and that detail contains them. It does not check empty/no-submission results, terminal status filtering, the detail not-found path, or the proctor feed’s field/event limit. `backend/e2e/admin.spec.js:6-18` checks only that polling starts when the Proctor panel is visible. The existing load test (`backend/scripts/load-test.js`) measures student login/start/save/heartbeat/submit; it does not call the staff attempts or proctor-feed endpoints.

**Why it matters:** The optimization’s core contracts and payload reduction can regress without a test failing. A test that only verifies field omission also does not establish that the summaries contain every field used by the grade table.

**Remediation:** Add focused API assertions for: the summary fields consumed by `js/admin/grades.js`; detail data needed by `js/admin/attempt-review.js`; active-only proctor feed shape and maximum five recent events; and no overlapping proctor requests while one response is held open. Add a small benchmark or response-byte assertion for attempts with representative answer/question/event data. Keep larger concurrency/load testing separate from the normal E2E suite.

### T3 — E2E execution and coverage percentage are unverified in this workspace

**Importance:** 6/10 · **Severity:** Low verification gap.

**Evidence:** `backend/playwright.config.js:3-9` requires `E2E_DATABASE_URL` to point to a database ending in `_test` or `_e2e`. No coverage tool/configuration was found during this focused review. The new E2E assertions were syntax-checkable but could not be run against the required isolated database in this session.

**Why it matters:** Static inspection cannot prove Prisma query shapes, cookie-auth behavior, or the end-to-end review modal path at runtime. A numeric test coverage percentage cannot be responsibly reported without instrumentation.

**Remediation:** Configure a disposable PostgreSQL E2E database in local/CI environments, run `npm run test:e2e`, and retain the test report. Add a coverage tool only if a measurable percentage is needed; it is not required to cover the specific authorization cases above.

## Authorization checklist (scoped endpoints)

| Check | Result | Evidence / note |
|---|---|---|
| Authentication before privileged handler | Pass | Both attempts routes use `requireTeacherOrAdmin()` (`attemptRoutes.js:190,206`). |
| Role-based function access | Pass | Guard allows teacher/admin/super-admin; student is excluded (`middleware/auth.js:15-23`). |
| Exam ownership / object scope | Pass | Both routes load the exam and call `assertTeacherOwnsExam` (`attemptRoutes.js:191-194,207-210`; `examAccess.js:4-9`). |
| Attempt bound to requested exam | Pass | Detail lookup filters by both `id: attemptId` and `examId: exam.id` (`attemptRoutes.js:210-212`). |
| Submission state bound to terminal attempts | Pass | Summary and detail queries accept only `SUBMITTED` and `AUTO_SUBMITTED` (`attemptRoutes.js:196,211`). |
| Sensitive response projection | Pass with authorized access | Summary omits answers/events/questions; the detail serializer returns them only after role and ownership checks (`attemptRoutes.js:119-169,203,220`). |
| Negative tests for role/ownership boundaries | Fail (coverage gap) | No student, anonymous, or other-owner denial assertion for this route. |
| JWT verification | Not applicable to this route | The application uses cookie-backed sessions (`middleware/auth.js:5-12`), not JWTs. Session implementation was outside this focused route review. |
| CSRF for this endpoint | Not applicable | The reviewed detail operation is GET/read-only. Unsafe session-backed request checks are separate middleware behavior. |
| Open redirect, bulk authorization, token scopes | Not applicable | Not part of the changed attempt-detail route. |

## Prioritized next actions

1. Add denial tests for student, unauthenticated, cross-owner, and mismatched exam/attempt requests.
2. Add regression assertions for grade-summary fields and proctor-feed projection/event cap.
3. Run the E2E suite against a dedicated disposable database; add endpoint measurements to the load test if performance impact needs a numeric baseline.

## Testing implementation assessment

- Unit tests exist (`backend/test/studentQuestionShape.test.js`), while the changed route behavior is covered by Playwright E2E assertions.
- Coverage percentage: **Unable to verify**; no coverage instrumentation was found in this scope.
- The existing E2E suite is configured for a separate database and single worker, which supports isolation, but this session lacked the required database URL to execute it.
- No application code was changed as part of this review.
