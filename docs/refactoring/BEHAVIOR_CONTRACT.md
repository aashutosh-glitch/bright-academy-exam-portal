# Functional behavior contract

Inventory of behavior that must be preserved. Only workflows actually implemented by the application are listed; nothing is invented. Evidence column names the file/function that implements it.

## Authentication and session

| ID | Module | Trigger | Expected result | Evidence | Verification |
|---|---|---|---|---|---|
| AUTH-1 | `js/login/auth.js` | submit credentials | session cookie set, role redirect | `backend/test/security-boundaries.test.js` | e2e/auth.spec.js |
| AUTH-2 | `backend/src` | invalid credentials | 401, no session | security tests | e2e/auth.spec.js |
| AUTH-3 | `js/api/http.js` | any API call | CSRF token attached on mutations | `http.js` | security tests |

## Administrator workflows

| ID | Module | Trigger | Expected result | Evidence | Verification |
|---|---|---|---|---|---|
| ADM-1 | `js/admin/core.js` | load admin page | `staffData` in memory, sessionStorage cleared | core.js:1-14 | e2e/admin.spec.js |
| ADM-2 | `js/admin/exams.js` | create/edit exam | persisted via API, list refreshed | exams.js | e2e/admin.spec.js |
| ADM-3 | `js/admin/question-bank/*` | author question | draft persisted, preview renders | editor-templates.js | e2e/question-formats.spec.js (currently red) |
| ADM-4 | `js/admin/ui.js` | toast call | appended to `.toast-area`, removed after 4000 ms | ui.js (now wrapper) | shared-ui.test.js |
| ADM-5 | `js/admin/theme.js` | toggle theme | 8 CSS vars + persistence under admin key | theme.js | browser-rendering.test.js |

## Teacher and paper preview

| ID | Module | Trigger | Expected result | Evidence | Verification |
|---|---|---|---|---|---|
| PRV-1 | `js/student/exam/paper-preview.js` | parent posts `student-paper-preview` | questions render, title/subject set, timer display set, no backend writes | paper-preview.js | none (gap) |
| PRV-2 | `js/student/exam/paper-preview.js` | any submit action | modal closes, no attempt created, no answer saved | `finalSubmit` returns early on `preview` | code review |
| PRV-3 | `js/student/exam/paper-preview.js` | theme toggle | document theme + button label updated | `setPreviewTheme` | code review |
| PRV-4 | `js/student/exam/paper-preview.js` | close button | posts `close-paper-preview` to parent | `closePaperPreview` | code review |

## Student examination

| ID | Module | Trigger | Expected result | Evidence | Verification |
|---|---|---|---|---|---|
| EXM-1 | `js/student/exam/entry.js` | open exam | attempt created via API, runner initialised | entry.js | e2e/student-exam.spec.js |
| EXM-2 | `js/student/exam/runner.js` | answer input | local answer map updated, autosave scheduled | runner.js | e2e/student-exam.spec.js |
| EXM-3 | `js/student/timer-autosave.js` | timer tick | autosave PATCH, pendingSave handling | timer-autosave.js | autosave.test.js |
| EXM-4 | `js/student/submission.js` | final submit (real) | attempt submitted via API, score returned, shared cache updated, submitted modal shown | submission.js | submission.test.js, e2e/student-exam.spec.js |
| EXM-5 | `js/student/submission.js` | preview submit | no-op (returns early) | `finalSubmit` | code review |
| EXM-6 | `js/student/submission.js` | timer expiry | autoSubmit called | `autoSubmit` | submission.test.js |
| EXM-7 | `js/student/submission.js` | failed submit before deadline | proctor/autosave/timer restarted, toast shown, retry possible | doSubmit catch | submission.test.js |
| EXM-8 | `js/student/proctor.js` | violation | recorded, toast shown, auto-submit at limit | proctor.js | code review |

## Shared interface

| ID | Module | Trigger | Expected result | Evidence | Verification |
|---|---|---|---|---|---|
| UI-1 | `js/shared/ui.js` | showToast, no host | host created, toast appended, removed after delay | shared/ui.js | shared-ui.test.js |
| UI-2 | `js/shared/ui.js` | showToast, host present | host reused, no duplicate | shared/ui.js | shared-ui.test.js |
| UI-3 | `js/shared/portal-format.js` | escapeHTML(null) | `''` | portal-format.js | portal-format.test.js |
| THM-1 | `js/student/core.js` | toggle theme | saved under `bright_exam_theme`, applied on load | core.js:28-90 | browser-rendering.test.js |

## Invariants for paper preview (must hold, not yet automated)

- No examination submission, answer save, timer start, proctoring start, session creation, or backend write occurs on the preview page.
- Question rendering, navigation, preview-only interactions remain as before.
- The preview page must load without unexpected console errors.