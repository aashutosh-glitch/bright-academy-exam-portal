# Portal architecture and code quality

Reviewed main at 8b350e3. This is a source audit with targeted local checks. Importance scores rank remediation priorities, not measured failure probabilities.

## Architecture

```mermaid
flowchart LR
  HTML[Generated role pages] --> UI[Deferred browser scripts]
  UI --> Cache[Session storage]
  UI --> API[Browser API client]
  API --> HTTP[Fastify middleware and routes]
  HTTP --> Service[Attempt and grading services]
  HTTP --> ORM[Prisma]
  Service --> ORM
  ORM --> DB[(PostgreSQL)]
  HTTP --> Redis[(Redis or local fallback)]
  Service --> Mail[Email transport]
```

Modularity assessment: 7/10. Feature folders, request validation, a separate grading service and the shared API client give changes identifiable owners. The weakest boundary is the browser attempt lifecycle, where several independently loaded scripts mutate the same state. Retain the current layered application. Introducing more services would add coordination cost before addressing the findings below.

## Findings and verification

| Importance | Evidence | Recommended change and acceptance check |
|---|---|---|
| 9/10 · Correctness, clean code | In js/student/submission.js, doSubmit clears timers and awaits saveAnswersToBackend but ignores its boolean result. In js/student/timer-autosave.js the save returns false on failure or when a write is in flight. Finalization can race the latest edit. On submit failure the handler restarts proctoring but leaves the timer and autosave stopped. | Give the submission path an explicit flush operation that waits for the current write and the latest revision. Keep the server deadline authoritative. Test a delayed save followed by an edit and immediate submit, a failed final save, and recovery from a failed submit. Verify persisted answers and timer behavior. |
| 9/10 · Security, consistency | In js/admin/grades.js, renderGradeExamSelect inserts exam titles into HTML. The completed row in renderGrades inserts a student name directly, while the missed row escapes it. The teacher view parses stored text as markup. | Construct options with the native Option constructor and insert names as text or use the existing escapeHTML helper. Test that a name and title containing angle brackets appear literally in both row types. |
| 8/10 · Testability, maintainability | .github/workflows/backend-checks.yml runs six handpicked syntax checks and a dependency audit. It omits the broader npm lint script, existing Node regression tests and generated-page checks. A workflow can pass despite a failing business-rule test. | Replace the manual file list with npm run lint. Run node --test test/*.test.js, the Python build tests and build-html.py --check on pull requests. Give the browser suite a dedicated disposable database. Verify these checks actually run on a PR. |
| 7/10 · Performance, scalability | backend/src/services/attemptService.js selects all eligible expired IDs, then awaits one grading transaction per attempt. Teacher reports and proctor reads await this work. At a shared deadline the first read can pay for an entire class. | Measure report latency and database pool occupancy around a simulated class deadline. Preserve the atomic status claim. If the budget is exceeded, process bounded batches outside the interactive read and preserve accurate terminal status for individual students. Avoid launching unbounded concurrent transactions. |
| 6/10 · Type safety | Browser payloads and attempt state use plain JavaScript. The current syntax check cannot detect an omitted field or a caller ignoring a failed save. Backend Zod request validation protects a different boundary. | Start strict checking at the attempt-summary and submission contracts using JSDoc and a scoped TypeScript check. Give summary and loaded-question data distinct types. Keep runtime validation for external input. Verify a wrong field type fails CI. |
| 5/10 · Modularity, simplicity | js/admin/question-bank/editor-templates.js is 767 lines and draft-editor.js is 491. File length is a navigation signal. Splitting every function would still leave the global dependencies. | When changing a question format, colocate its preparation and rendering logic only where callers share that format. Keep the common entry point. Run the question-format and table-answer browser tests after each extraction. |
| 5/10 · Observability | backend/src/app.js emits a console message claiming Redis connected after connectRedis returns, including fallback mode. backend/src/middleware/errorHandler.js logs expected application errors at error level alongside unexpected failures. | Use the structured application logger for startup, record the actual Redis mode, and distinguish expected client rejections from server failures. Verify request IDs and redaction in captured logs for both paths. |
| 4/10 · Documentation | The repository contains architecture notes and a file map, but the save-to-submit handoff currently requires tracing browser scripts, routes and the grading transaction. | Alongside the submission fix, document who owns the deadline, what constitutes an acknowledged save, what may be retried and when grading locks answers. Link those invariants to their tests. |

## Checks and limits

All eight existing Node tests passed and all three generated pages matched their sources. These checks do not exercise the save/submit race. The scaling finding follows from the query and transaction sequence; production latency, capacity, and failure rates require measurement. This review did not run a penetration test, browser suite or production load test.
