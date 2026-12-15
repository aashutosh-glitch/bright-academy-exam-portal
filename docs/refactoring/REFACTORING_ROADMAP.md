# Refactoring Roadmap

Companion to `CODEBASE_FRONTEND_ARCHITECTURE_AUDIT.md`. Finding IDs (CQ-xxx) refer to that report.
Nothing in this roadmap is approved or started. Implementation begins only after explicit owner approval.

**Baseline at audit time:** branch `main`, head `f48da19`, 20 uncommitted frontend files (CSS ×12, HTML ×4, JS ×2, `html-src/admin/scripts.html`). The roadmap assumes those changes are either committed or explicitly carried into Phase A; do not mix them into a refactoring batch.

**Non-negotiables for every phase**

- The exam window takes precedence: no batch touches `timer-autosave.js`, `submission.js` or the grading path while an exam is live.
- `python3 scripts/build-html.py` after any HTML/CSS edit; `--check` must pass.
- `cd backend && npm run lint` after any JS edit (it covers `../js`).
- One batch = one reviewable, revertible change set. Report the batch's actual check results.
- No dependency additions, no framework migration, no CSS preprocessor, no bundler in this roadmap.

---

## Phase A — Baseline and verification

**Goal:** prove the starting point before touching anything.

| Step | Command / action | Expected |
|---|---|---|
| A1 | `git status --short`, `git log --oneline -3` | Record the 20 modified files and head |
| A2 | `python3 scripts/build-html.py --check` | `OK` for all four pages |
| A3 | `cd scripts && python3 -m unittest test_build_html.py` | 2 tests pass |
| A4 | `cd backend && npm run lint` | 122 files pass |
| A5 | `cd backend && node --test test/portal-format.test.js test/attempt-normalizers.test.js test/browser-rendering.test.js` | 39 tests pass |
| A6 | Start the API + DB, run `backend/e2e/student-exam.spec.js` and `question-formats.spec.js` | Establish the real baseline (may reveal pre-existing failures) |
| A7 | Manual smoke: login, open a question, save, start an attempt, answer, autosave, submit | Record timings and any console errors |
| A8 | Take a Lighthouse baseline on `admin.html` and `student.html` with a cold cache | Numbers to compare in Phase E; mark as machine-specific |

**Dependencies:** none. **Affected files:** none (read-only).
**Acceptance:** every command's actual output recorded, including failures. Pre-existing failures are listed and excluded from later blame.
**Risk:** DB/browser setup may be unavailable. If so, record the checks as "not run" and proceed — never substitute a partial run for a pass.
**Rollback:** none needed.

---

## Phase B — Low-risk cleanup

Small, isolated deletions and consolidations. Each batch is independently revertible.

### B1 — Consolidate toasts (CQ-004, CQ-005)

- **Files:** new `js/shared/ui.js`; delete bodies in `js/admin/ui.js`, `js/student/ui.js`, `js/login/ui.js` (keep page-specific modal helpers where they exist); add `<script defer src="js/shared/ui.js">` before the page UI script in `html-src/admin/scripts.html`, `html-src/student/scripts.html`, `html-src/login/scripts.html`, `html-src/student/exam/preview.html`.
- **Change:** adopt the login variant (lazy host creation, 4000 ms).
- **Acceptance:** success and error toast on all four pages, including paper-preview which currently has no host; no console error when the host is missing.
- **Risk:** Low. **Rollback:** revert one commit; the page scripts still define their own copies until removed in the same commit, so remove both together.

### B2 — Consolidate theme engine (CQ-005)

- **Files:** new `js/shared/theme.js`; `js/admin/theme.js`, `js/student/core.js` (theme block), both script lists.
- **Change:** one setter parameterised by storage key (`ba_admin_theme_mode`, `ba_student_theme_mode`) and brand-token fallback.
- **Acceptance:** theme survives reload per portal; branding update still re-applies; exam theme toggle still works.
- **Risk:** Low (the two bodies are near-identical). **Rollback:** revert; no stored data changes.

### B3 — Remove unreachable submit branch (CQ-008)

- **Files:** `js/student/submission.js` (`doSubmit` else-branch, `canOpenSubmittedReview`), `js/admin/core.js` (`addAuditEntry` → `renderAudit()` call sites or one-line alias).
- **Acceptance:** preview submit returns without network; real submit still flushes then submits; failed submit still restores timer/autosave/proctor; `backend/test/submission.test.js` passes.
- **Risk:** Medium — this is the exam path. Do it outside an exam window and run the submission tests.
- **Rollback:** revert; the branch was unreachable, so behaviour is unchanged.

### B4 — Remove verified-dead CSS and tokens (CQ-018)

- **Files:** `css/common/utilities/helpers.css`, `divider.css`, `css/pages/admin/records/question-review.css`, `tokens.css` (`--navy-800`, `--navy-900`).
- **Prerequisite:** rendered-page class audit (open each page, query used classes) to confirm the static-search result.
- **Acceptance:** `--check`; computed-style cascade snapshot unchanged; no visual difference on admin records/review.
- **Risk:** Low–Medium (dynamic classes). **Rollback:** revert per file.

### B5 — Repository hygiene (CQ-017)

- **Files:** remove `logo 2.png`, `imported_symbols.txt`, `exported_symbols.txt` from version control; move `audits/` → `docs/audits/`; confirm `backend/.env.save` and `backend/server.log` are ignored; remove the `logo 2.png` entry from `server.js` `PAGES`.
- **Acceptance:** all four pages load with no 404; `git status` clean of build outputs.
- **Risk:** Low. **Rollback:** `git checkout` the paths.

---

## Phase C — Duplication reduction

### C1 — Shared question-table CSS (CQ-010)

- **Files:** new `css/common/components/question-content.css`; remove the block from `css/pages/admin/question-editor/content.css` and `css/pages/student/exam-questions.css`; import from `css/common/shared.css`.
- **Why here:** both pages already load the shared index, so no HTML change is needed.
- **Acceptance:** identical computed values for the 20 affected selectors on both pages; same question rendered in the admin editor and the student runner looks the same; `--check`.
- **Risk:** Medium — cascade position changes. Verify any page-specific override that intentionally follows the block.
- **Rollback:** restore the two blocks; delete the new file and its import.

### C2 — Resolve divergent global names (CQ-015)

- **Files:** `js/student/exam/runner.js`, `js/admin/question-bank/question-data.js` (`questionContentTables`), `js/student/proctor.js`, `js/admin/proctor.js` (`normalizeViolationLimit`), plus the other 16 duplicate names.
- **Change:** prefix page-local helpers (`adminStatusBadge`, `studentQuestionContentTables`) or consolidate genuinely identical ones into `js/shared/`.
- **Acceptance:** `npm run lint`; both portals load; question tables and violation limits behave as before.
- **Risk:** Medium (rename breadth). Do it one portal at a time.
- **Rollback:** revert per portal.

### C3 — Component modifiers instead of page overrides (CQ-012)

- **Files:** `css/common/components/buttons.css`, `forms.css`, the 14 page files that restate `.btn`/`.input-field`.
- **Rule:** convert a page override into a modifier only where the computed result is identical; otherwise leave it and document why.
- **Acceptance:** cascade snapshot diffs are empty for converted selectors; toolbars/filters/modals unchanged.
- **Risk:** Medium. **Rollback:** per file.

---

## Phase D — Structural refactoring

### D1 — Dialog controller and `<dialog>` conversion (CQ-002, CQ-019)

- **Files:** `js/shared/ui.js` (open/close, focus save/restore, Escape), 13 modal fragments, `css/common/components/modals.css`, the 3 existing `<dialog>` nodes for consistency.
- **Order:** helper first (wrapping the current display toggles), then convert modals one page at a time, admin before student.
- **Acceptance:** keyboard protocol per modal — open with Enter, Tab stays inside, Escape closes, focus returns to the trigger; screen reader announces the title; no layout change behind the overlay.
- **Risk:** Medium–High. Native `::backdrop` and top-layer stacking differ from the current fixed overlay; the question editor already nests a `<dialog>`, so verify nested behaviour explicitly.
- **Rollback:** the helper can keep using `style.display` while markup migrates; revert page by page.

### D2 — Exam host contract (CQ-006)

- **Files:** new `js/student/exam/host.js`, `portal-host.js`, `preview-host.js`; call sites in `runner.js`; `html-src/student/scripts.html`, `html-src/student/exam/preview.html`; `js/student/exam/paper-preview.js` (drop no-ops).
- **Why this order:** it follows D1 deliberately — modals and toasts are the visible surface, the runner contract is the risky one, and both benefit from a stable shared UI module.
- **Acceptance:** paper preview answers and theme toggle work; portal autosave/proctor unchanged; `backend/e2e/student-exam.spec.js` passes; removing a host method fails at load, not mid-exam.
- **Risk:** High — exam-critical. Schedule outside exam windows; add a focused Playwright preview spec before refactoring.
- **Rollback:** keep `paper-preview.js` shims until the host is proven; revert the runner call sites first.

### D3 — Preview stylesheet list (CQ-013, part 1)

- **Files:** new `css/pages/student/exam-preview.css`; a head marker for `paper-preview.html`; `PAGES` entry if a new document fragment is required.
- **Acceptance:** preview loads ~10 stylesheets instead of 28; computed styles for runner, dialogs, topbar unchanged; request count recorded.
- **Risk:** Low–Medium (missed sheet = broken layout). Compare screenshots before/after.
- **Rollback:** revert the marker to the student index.

### D4 — Split oversized modules (CQ-014)

- **Files:** `js/admin/question-bank/editor-templates.js` (951) → `templates/` by format; `js/admin/groups.js` (538) → render vs membership; optionally `js/admin/exams.js`.
- **Trigger:** only when a question format or group feature is next changed. Do not split for line count alone.
- **Acceptance:** `question-formats.spec.js`, `table-answer-types.spec.js`, manual authoring of all six formats; `npm run lint`.
- **Risk:** Medium (script order, global names).
- **Rollback:** one extraction per commit.

---

## Phase E — Performance optimization

Only after Phase A measurements exist.

| Batch | Change | Acceptance |
|---|---|---|
| E1 | Reduce the Google Fonts request to reachable families/weights (`html-src/admin/document.html`, `login/document.html`) | Same rendered typography for the default and each branding option; fewer font requests |
| E2 | Defer or condition the less-used admin CSS? **No** — skipped: no measurement justifies splitting the admin index, and it would break cascade reasoning |
| E3 | Consider `content-visibility` or table virtualization for the largest admin lists | Only if Lighthouse/Interaction to Next Paint shows a problem on a realistic dataset |

**Risk:** font changes can shift layout; measure CLS before/after. **Rollback:** restore the original font URL.

---

## Phase F — Validation and regression testing

| Check | Command | Gate |
|---|---|---|
| Page assembly | `python3 scripts/build-html.py --check` | Required |
| Build unit tests | `cd scripts && python3 -m unittest test_build_html.py` | Required |
| JS syntax | `cd backend && npm run lint` | Required |
| Node tests | `cd backend && node --test test/*.test.js` (with `DATABASE_URL`) | Required before merge |
| E2E | `cd backend && npm run test:e2e` | Required before release |
| Keyboard/a11y | Manual protocol on 13 modals, nav, answer options | Required before release |
| Responsive | Width sweep at 480/768/1024/1280 and the current sticky values | Required for CSS batches |
| Exam path | Start attempt, edit, force a failed save, submit, deadline auto-submit | Required for D2 |
| Auth | Sign in/out, CSRF on a mutation, expired session | Required for shared-module batches |

Any failure is reported, not hidden by weakening an assertion.

---

## Phase G — Prevent future degradation

1. **CI (CQ-016):** replace the six hand-picked `node --check` calls with `npm run lint`; add `node --test test/*.test.js`, `python3 scripts/build-html.py --check`, the Python unittest, and one Playwright spec. A deliberately broken branch must fail.
2. **Boundaries:** document the load-order contract and the shared modules in `CODE_QUALITY_STANDARDS.md`; require a script-list update in any PR that adds a JS file.
3. **Naming:** page-local helpers carry a page prefix unless promoted to `js/shared/`.
4. **CSS:** new breakpoints only from the four approved values; new shared component styles go to `css/common/components/`, not page files.
5. **Review checklist:** every PR answers the six questions in `CODE_QUALITY_STANDARDS.md` (foundation, placement, duplication, escaping, focus, cache).
6. **AI-agent rules:** agents must run the build and the lint before reporting; must not add dependencies; must not "fix" unused classes by deleting without a rendered-page check.

---

## Dependency graph of the phases

```text
A ──► B1 ──► B2 ──► B3 ──► B4 ──► B5
      │
      └────► C1 ──► C2 ──► C3
                    │
                    └────► D1 ──► D2 ──► D3 ──► D4
                                        │
A (measurements) ──────────────────────► E1 ──► E3
All ───────────────────────────────────► F ──► G
```

C1 can run in parallel with B2/B3. D2 must not start before D1's UI module exists. E must not start before A8.

---

## Effort and priority summary

| Finding | Phase | Effort | Priority |
|---|---|---|---|
| CQ-006 preview host | D2 | Medium | P1 |
| CQ-001 inline handlers/CSP | D1 + staged | Large | P1 |
| CQ-002 dialog semantics | D1 | Medium | P1 |
| CQ-004 toast host | B1 | Small | P1 |
| CQ-016 CI gap | G | Small | P1 |
| CQ-005 duplicated UI primitives | B1, B2 | Small | P2 |
| CQ-008 dead branches | B3 | Small | P2 |
| CQ-009 unescaped handler IDs | D1 (with delegation) | Small | P2 |
| CQ-010 table CSS | C1 | Medium | P2 |
| CQ-015 duplicate globals | C2 | Medium | P2 |
| CQ-017 root hygiene | B5 | Small | P3 |
| CQ-018 unused CSS | B4 | Small | P3 |
| CQ-019 focus/keyboard | D1 | Small | P2 |
| CQ-003 missing h1 | B5 or standalone | Small | P2 |
| CQ-007 shared store divergence | C2 (decision first) | Small | P2 |
| CQ-011 breakpoints | post-F | Medium | P3 |
| CQ-012 component overrides | C3 | Medium | P3 |
| CQ-013 payload | D3 + E1 | Small | P3 |
| CQ-014 oversized modules | D4 | Large | P3 |
| CQ-020 display toggling | D1 | Small | P3 |

**Skipped on purpose:** bundling, minification pipeline, TypeScript migration, CSS preprocessor, component framework, admin CSS split. Revisit only if Phase A or E measurements justify the cost.
