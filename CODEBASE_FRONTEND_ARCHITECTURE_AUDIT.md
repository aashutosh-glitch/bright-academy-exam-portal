# Frontend Architecture and Code Quality Audit

Bright Academy Examination Portal — HTML, CSS, JavaScript, assets and build.
Audit date: 2026-12-07. Read-only source audit. No production file was modified to produce this report.

---

## 1. Executive summary

The frontend is a **hand-built, framework-free multi-page application** assembled from feature fragments by a small Python build script. That choice is sound for this product: four pages, no client router, no component runtime, a Fastify API, and a team that must keep an exam runner predictable during a live exam window. The code is not disorganised; it is organised around **pages and features**, with CSS indexes that define cascade order and a documented rebuild step.

The problems are concentrated in three areas:

1. **The browser layer is a set of 55 classic scripts joined by load order and implicit globals.** 53 distinct handler functions are referenced directly from `admin.html` markup, one page (`paper-preview.html`) loads 4 of the scripts the runner needs and patches the rest with no-op shims, and the same helper names (`showToast`, `getSharedData`, theme setters, `escapeHTML`) exist as separate implementations per portal. This is the main source of fragility, not file count.
2. **The modal and feedback UI is semantic-free.** 11 modals in the admin page are `div.modal-backdrop` containers with zero `role="dialog"`, zero `aria-modal`, no focus trap, no focus return and no Escape handling, while the codebase already demonstrates the correct `<dialog>` pattern three times. Toast output depends on a `.toast-area` element that exists on only three fragments and not at all on the paper-preview page.
3. **Duplication has started to drift.** The entire `question-content-table` style block exists twice (admin editor and student runner), `showToast` exists three times, the theme engine twice, and 18 function names are defined in more than one file with different bodies. None of this is broken today; all of it makes the next change land in the wrong place.

Two claims need to be stated plainly. First, **no runtime performance measurement was taken**; the payload observations below are source and request-count facts, not lab numbers. Second, **the pages were not rendered or clicked through** in a browser during this audit; accessibility findings are source-evidence based and require manual verification with a screen reader and keyboard.

Nothing here justifies a framework migration or a service split. The recommended direction is: keep the architecture, delete duplicated helpers, give the browser layer three small shared modules, adopt `<dialog>`, and add the checks the repository already owns to CI.

---

## 2. Audit scope

**In scope:** `index.html`, `admin.html`, `student.html`, `paper-preview.html` (generated), all 38 files in `html-src/`, all 55 files in `js/`, all 63 files in `css/`, `scripts/build-html.py` and its test, `scripts/test_build_html.py`, `server.js`, asset references, `.github/workflows/backend-checks.yml`, and the frontend-facing parts of `backend/src/app.js` (CSP and headers only).

**Out of scope:** backend route/service/ORM implementation, Prisma schema and migrations, email, rate-limit tuning, deployment infrastructure, and the untracked `.agents/skills/` tree (~77 MB, not project source).

**Explicitly not verified:** live login, exam start/submit, visual appearance, responsive rendering, Lighthouse/axe runs, real network timing, and the Playwright suite (requires a database and browsers).

---

## 3. Technology stack

| Layer | Technology | Evidence |
|---|---|---|
| Pages | 4 static HTML files generated from 38 fragments | `scripts/build-html.py`, `PAGES` map |
| Styling | 63 plain CSS files, 17 imported indexes, content-hashed query strings | `css/common/shared.css`, `css/pages/*.css`, build `stylesheet_links()` |
| Behaviour | 55 classic browser scripts, `defer`, global functions, no modules, no bundler | `html-src/*/scripts.html` |
| API | Fastify 5, Prisma 5, PostgreSQL, Redis, Zod validation | `backend/package.json`, `backend/src/app.js` |
| Auth | HttpOnly signed cookies + CSRF token endpoint | `js/api/http.js`, `backend/src/app.js` |
| Static host | 220-line zero-dependency Node server with gzip, immutable `?v=` caching, allowlist + realpath check | `server.js` |
| Build | Python 3, SHA-256 content hashing, `--check` mode | `scripts/build-html.py` |
| Tests | `node:test` (10 files), Playwright e2e (9 specs), Python unittest (2 tests) | `backend/test/`, `backend/e2e/`, `scripts/` |
| CI | GitHub Actions: 6 hand-picked `node --check` + `npm audit` | `.github/workflows/backend-checks.yml` |

There is no TypeScript, JSX, templating engine, CSS preprocessor, or runtime dependency in the browser. Every third-party resource is one Google Fonts stylesheet.

---

## 4. Methodology

1. Read `README.md`, `AGENTS.md`, `CLEAN_GITHUB_FILES.md`, the build script, `server.js`, and the previous audits in `audits/`.
2. Enumerated every file with `os.walk` (the Desktop filesystem makes repo-root `find`/`grep` time out; all scans were directory-scoped).
3. Parsed the four generated pages for element counts, duplicate IDs, heading outlines, modal containers, ARIA attributes, inline style/handler counts, script and stylesheet references, and reference resolution.
4. Parsed all JS for top-level function declarations, duplicate names, `window.*` assignments, `innerHTML` writes, and cross-file copy patterns.
5. Parsed all CSS for selector duplication across files, identical rule bodies, `!important`, `transition: all`, hardcoded colours, design-token usage, breakpoints, and classes with no literal reference in JS/HTML.
6. Read the highest-risk modules end to end (`admin/core.js`, `api/http.js`, `api/client.js`, `student/core.js`, `student/timer-autosave.js`, `student/submission.js`, `student/exam/paper-preview.js`, `admin/grades.js`, `branding.js`, `shared/portal-format.js`).
7. Ran the checks the repository owns: `python3 scripts/build-html.py --check`, the Python build tests, `npm run lint` (syntax, 122 files), and three pure `node:test` files (39 tests).
8. Classified every finding by severity, confidence and refactoring risk; anything dependent on runtime state is marked accordingly.

No automated HTML validator, Stylelint, ESLint, axe or Lighthouse was installed; adding dependencies was out of scope for a read-only audit.

---

## 5. Current architecture

The application is a **hybrid page-based + feature-sliced architecture**:

- **Page assembly (build time).** Each root page is a fixed ordered list of fragments. `html-src/admin/document.html` supplies `<head>`; `shell.html` supplies the sidebar and `<main>`; `pages/*.html` supply page bodies; `modals/*.html` supply dialogs; `scripts.html` supplies the script list. The build only substitutes stylesheet markers, so the fragment order is the document order and therefore the cascade and the script order.
- **Feature ownership (CSS).** `css/pages/admin/<feature>.css` sits next to the feature's markup and JS. Indexes (`css/common/shared.css`, `css/pages/admin.css`, `css/pages/student.css`, `css/pages/login.css`) define order. Nested indexes exist for question editor, records, access groups, branding and preview.
- **Feature ownership (JS).** `js/admin/question-bank/`, `js/admin/users/`, `js/student/exam/`, `js/api/`, `js/login/` are coherent feature folders. There is no module boundary; sharing happens through the global object and through globally-scoped function names.
- **State.** Two models coexist: admin keeps `staffData` in memory and clears `sessionStorage` on load; student reads and writes `ba_shared_data` in `sessionStorage` under the same `getSharedData`/`saveSharedData` names. Server state is authoritative; the browser copies are caches.
- **Rendering.** All rendering is string concatenation into `innerHTML` (107 assignments), with `escapeHTML`/`escapeAttr` from `js/shared/portal-format.js` used broadly.

This pattern is suitable for the product's size. The risk is not the pattern; it is that the implicit contracts of the pattern (load order, global names, fragment order, one shared store) are undocumented and unenforced.

---

## 6. Current directory structure

```text
.
├── index.html  admin.html  student.html  paper-preview.html   generated, committed
├── html-src/                       38 source fragments
│   ├── login/                      document, brand panel, sign-in, create-account, scripts
│   ├── admin/                      document, shell, scripts, pages/ (9), modals/ (7)
│   ├── student/                    document, shell, scripts, pages/ (3), profile, review,
│   │   └── exam/                   runner, preview, dialogs, instructions
│   └── shared/                     portal-end.html
├── css/
│   ├── common/                     index + foundation/ components/ layout/ utilities/
│   └── pages/                      login.css, student.css, admin.css indexes
│       ├── admin/                  exams, proctor, analytics, access-groups (+folder),
│       │                           question-bank (+folder), question-editor (+folder),
│       │                           records (+folder), branding (+folder/preview), etc.
│       ├── login/                  card, hero, responsive, visibility
│       └── student/                exam-*, review, submission, portal, responsive, ...
├── js/
│   ├── api/                        http, client, payloads, *-normalizers
│   ├── login/                      state, auth, create-account, ui, auto-redirect
│   ├── admin/                      core, ui, theme, dashboard, exams, groups, grades, ...
│   │   ├── question-bank/          state, list, question-data, editor-templates,
│   │   │                           editor-controls, draft-editor, actions
│   │   └── users/                  state, registry, sections, management, bulk-import
│   ├── student/                    core, ui, data, dashboard, results, profile, review, ...
│   │   └── exam/                   state, entry, runner, paper-preview
│   └── shared/                     portal-format.js
├── scripts/                        build-html.py, test_build_html.py
├── backend/                        Fastify API (separate package)
├── audits/                         5 prior audit documents
├── docs/obsidian-vault/            architecture / API / manuals / PM notes
├── .github/workflows/              backend-checks.yml
└── server.js, logo.png, logo 2.png, robots.txt, symbol dumps
```

Folder responsibilities are largely correct: features own their CSS and JS, shared components live in `css/common`, and page manifests are explicit. The weak spots are at the root (see CQ-017) and in `js/shared/` (one file, while three duplicated helpers live elsewhere).

---

## 7. Files inspected and files excluded

**Inspected in full or in material part (68 files):** the four generated pages; every `html-src` fragment that defines structure or scripts (24); `scripts/build-html.py`, `scripts/test_build_html.py`; `server.js`; `js/api/{http,client}.js`; `js/shared/portal-format.js`; `js/branding.js`; `js/admin/{core,ui,theme,grades}.js`; `js/student/{core,ui,timer-autosave,submission}.js`; `js/student/exam/paper-preview.js`; `js/admin/question-bank/{editor-templates,draft-editor,question-data}.js` (structure and duplicate regions); `backend/package.json`; `backend/src/app.js` (headers/CSP only); `backend/scripts/check-js-syntax.js`; `.github/workflows/backend-checks.yml`; `audits/*.md`; `README.md`, `AGENTS.md`, `CLEAN_GITHUB_FILES.md`.

**Scanned mechanically, not read line by line:** the remaining 40 JS files and 55 CSS files (regex/structural analysis), `backend/prisma/`, `backend/src/routes/`, `backend/src/services/`, `backend/e2e/` specs, `docs/obsidian-vault/`, `.agents/skills/`.

**Excluded:** `backend/node_modules/`, `backend/.infra/`, `backend/.tools/`, `.git/`, `.cloud-attachments/`, `backend/test-results/`, `.playwright-mcp/`, `backend/.env` and other environment files (never read), `backend/.env.save`, `backend/server.log`.

---

## 8. Automated tools and commands executed

All commands were run from the repository root unless noted. Exit codes are the real ones.

| Command | Result |
|---|---|
| `git status --short` | 20 modified files (CSS ×12, HTML ×4, JS ×2, `html-src/admin/scripts.html`), plus untracked `.agents/skills/**` |
| `git log --oneline -3` | `f48da19`, `09ad3a9`, `767e87e` on `main` |
| `python3 scripts/build-html.py --check` | `OK index.html`, `OK admin.html`, `OK paper-preview.html`, `OK student.html`; exit 0 |
| `cd scripts && python3 -m unittest test_build_html.py` | `Ran 2 tests ... OK`; exit 0 |
| `cd backend && npm run lint` | `JavaScript syntax check passed for 122 file(s).`; exit 0 |
| `cd backend && node --test test/portal-format.test.js test/attempt-normalizers.test.js test/browser-rendering.test.js` | 39 tests, 39 pass, 0 fail; exit 0 |
| Structural Python analysis | element/id/ARIA/handler/script/CSS counts below |
| `grep`-based verification | every line reference in this report |

**Not executed:** HTML validation, Stylelint, ESLint, Knip, jscpd, Madge, axe-core, Lighthouse, Playwright e2e, the remaining 7 `node:test` files (several require `DATABASE_URL`), and any live server session.

---

## 9. Audit coverage and limitations

| Area | Coverage | Limitation |
|---|---|---|
| HTML structure and semantics | All 4 pages and all 38 fragments | No validator; nesting verified by reading and counts, not by a parser |
| CSS architecture | All 63 files, structural analysis | No computed-style or visual check; cascade reasoning is source-based |
| JavaScript quality | All 55 files scanned; 10 read in depth | No runtime heap/coverage data; dynamic evaluation cannot be ruled out |
| Dead code | CSS classes, functions, assets | Static search only; dynamically composed class names remain possible |
| Performance | Request counts, file sizes, render-blocking structure | **No measured timings**; no Lighthouse, no throttling, no device tests |
| Accessibility | Markup roles, labels, focus mechanics, reduced motion | No screen-reader, keyboard or axe run; contrast not re-measured here |
| Security (frontend) | Escaping, CSP relationship, storage, inline handlers | No penetration test; backend authz out of scope |
| Tests / CI | Commands above | E2E suite not run; DB-dependent tests not run |

**Overall coverage:** roughly 70% of frontend source by material inspection. Scores below reflect only the assessed scope.

---

## 10. Complete findings register

| ID | Title | Category | Severity | Confidence | Risk | Priority |
|---|---|---|---|---|---|---|
| CQ-001 | 155 inline event handlers make a page-level CSP impossible | Security / Architecture | High | Confirmed | Medium | P1 |
| CQ-002 | Div-based modals have no dialog semantics, focus trap, or Escape | Accessibility | High | Confirmed | Medium | P1 |
| CQ-003 | Admin page has no `h1`; page titles are `div`s | HTML | Medium | Confirmed | Low | P2 |
| CQ-004 | Toast host missing on paper-preview; `showToast` assumes it exists | Reliability | High | Confirmed | Low | P1 |
| CQ-005 | `showToast` ×3, theme engine ×2, `escapeHTML` ×2, per-portal modal helpers | Duplication | Medium | Confirmed | Low | P2 |
| CQ-006 | Global load-order contract; paper-preview patches missing scripts with no-ops | Architecture | High | Confirmed | High | P1 |
| CQ-007 | Shared-data store diverges under identical function names | State / Architecture | Medium | Confirmed | Medium | P2 |
| CQ-008 | Unreachable branches and argument-ignoring functions | Dead code | Medium | High | Low | P2 |
| CQ-009 | Dynamic IDs interpolated raw into inline handler strings | Security | Medium | High | Low | P2 |
| CQ-010 | `question-content-table` styles duplicated across portals; 20 identical rule bodies | CSS / Duplication | Medium | Confirmed | Medium | P2 |
| CQ-011 | 17 distinct pixel breakpoints | CSS | Medium | Confirmed | Medium | P3 |
| CQ-012 | Page files re-style shared components (`.btn` 22 references, `.input-field` 22) | CSS | Medium | Confirmed | Medium | P3 |
| CQ-013 | Unbundled payload: 34 scripts / 37 stylesheets / 8 font families on admin | Performance | Medium | High | Medium | P3 |
| CQ-014 | Oversized modules (951, 896, 538, 475 lines) | Maintainability | Medium | Confirmed | Medium | P3 |
| CQ-015 | 18 function names defined in multiple files with divergent bodies | Duplication | Medium | Confirmed | Medium | P2 |
| CQ-016 | CI does not run the checks the repo already has | Reliability | Medium | Confirmed | Low | P1 |
| CQ-017 | Root-level stray and unreferenced files | Organization | Low | Confirmed | Low | P3 |
| CQ-018 | 52 CSS classes with no literal reference, 2 unused tokens, 4 `transition: all`, 10 `!important` | Dead code / CSS | Low | Medium | Low | P3 |
| CQ-019 | Focus indicators exist for forms only; `role="button"` divs ignore Space; no focus return | Accessibility | Medium | High | Medium | P2 |
| CQ-020 | Visibility toggled via `style.display` instead of the existing `is-hidden` class | Consistency | Low | Confirmed | Low | P3 |

Counts by severity: High 4, Medium 11, Low 5. No Critical finding was established.

---

## 11. HTML quality findings

Measured on the generated pages (the fragments are already concatenated, so these are what the browser receives):

| Page | Elements | `div` | `span` | IDs (duplicates) | Inline styles | Inline handlers | `<h1>` | Scripts | Stylesheets | Raw size |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `index.html` | 157 | 32 | 9 | 21 (0) | 0 | 13 | 1 | 13 | 20 (+1 font) | 13 KB |
| `admin.html` | 1,149 | 376 | 46 | 249 (0) | 0 | 104 | 0 | 34 | 37 | 75 KB |
| `student.html` | 335 | 125 | 29 | 78 (0) | 0 | 27 | 2 | 22 | 28 | 21 KB |
| `paper-preview.html` | 139 | 41 | 21 | 34 (0) | 0 | 11 | 0 | 4 | 28 | 9.7 KB |

**Healthy:** no duplicate IDs on any page, zero inline `style` attributes, no inline `<script>` blocks, valid `<!DOCTYPE>`/`lang`, one `main` per portal page, real `<form>` elements in admin, six data tables with `<thead>`, and every script/style reference resolves on disk.

**Weak:** generic containers carry the structure (376 `div` vs 11 `section` in admin), modals are divs, page titles are divs, and the login page uses `role="main"` on a div instead of `<main>`. None of this is invalid; it is uninformed semantics.

### Finding CQ-001: inline event handlers vs CSP

**Title:** 155 inline event handlers across the four pages make a page-level Content-Security-Policy impossible.

**Category:** Security / Architecture
**Severity:** High
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** `html-src/admin/shell.html`, `html-src/admin/pages/*.html`, `html-src/admin/modals/*.html`, `html-src/student/shell.html`, `html-src/student/exam/*.html`, `html-src/login/sign-in.html`, `html-src/login/create-account.html`, `html-src/admin/scripts.html`, `html-src/student/scripts.html`; generated pages; `backend/src/app.js:47-64`.

**Line references:** 104 handlers in `admin.html`, 27 in `student.html`, 13 in `index.html`, 11 in `paper-preview.html`; representative: `html-src/admin/shell.html:5` (`onclick="goDashboard()"`), `html-src/admin/pages/exams.html:22` (`oninput="renderExamPage()"`), `html-src/student/exam/runner.js:127` (generated `oninput`).

**Current implementation:**
```html
<button class="nav-item active" onclick="showPage('dashboard',this)">
<input class="input-field" id="examSearch" oninput="renderExamPage()">
```

**Evidence:** The production CSP configured in `backend/src/app.js` declares `scriptSrc: ["'self'"]` with no `'unsafe-inline'`/`'unsafe-hashes'`. Inline handlers are inline script. The CSP is currently attached to API responses only — the pages are served by `server.js`, which sets no CSP — so the document has *no* CSP today, and the policy the backend advertises could not be applied to the document without breaking 155 controls.

**Root cause:** The page was built with direct handler attributes for brevity, and the security policy was written for the API boundary later.

**Impact:** (a) XSS mitigation via CSP is unavailable for the HTML that actually renders the app; (b) every function referenced from markup must stay global and loaded before first interaction, which locks the architecture in CQ-006; (c) refactoring any handler requires searching markup, not code.

**Recommended improvement:** Introduce one delegated listener per page (`data-action` attributes) for the highest-traffic handlers first (navigation, modal open/close, table row actions), and give `server.js` (or the production CDN) the same CSP as the API with `script-src 'self'`. Do this incrementally; do not rewrite all 155 at once.

**Proposed code:**
```html
<button class="nav-item" data-action="show-page" data-page="dashboard">
```
```js
document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const actions = { 'show-page': () => showPage(el.dataset.page, el) };
  actions[el.dataset.action]?.();
});
```

**Proposed file location:** delegate helper in `js/shared/ui.js` (new, small), listeners initialised from `js/admin/core.js` and `js/student/core.js`.

**Affected dependencies:** every fragment that carries a handler; `server.js` headers; CSP config.

**Behavior preservation:** the same functions are called with the same arguments; `event.preventDefault()` and `stopPropagation()` cases must be enumerated before conversion (e.g. `pointerdown="event.preventDefault()"` in the question editor button).

**Validation plan:** keyboard and click every converted control in the admin and student pages; assert no `console` CSP violation with the new header; keep unconverted handlers working.

**Priority:** P1 — the security posture cannot improve until this is addressed.
**Estimated effort:** Large (155 sites), but it is mechanical and can be staged per page.

### Finding CQ-002: modals without dialog semantics

**Title:** 11 admin modals and 3 student modals are `div` backdrops with no role, no focus management and no Escape handling.

**Category:** Accessibility
**Severity:** High
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** `html-src/admin/modals/{profile,exam-editor,access-groups,question-editor,review-settings,users,attempt-review}.html`, `html-src/admin/pages/*.html` (three additional backdrops), `html-src/student/exam/{runner,runner-dialogs}.html`, `js/admin/ui.js:2`, `js/student/profile.js`.

**Line references:** `html-src/admin/modals/attempt-review.html:2`, `html-src/admin/modals/question-editor.html:2`, `js/admin/ui.js:2` (`closeModal`), `admin.html` (0 `role="dialog"`, 0 `aria-modal`, 3 `<dialog>`).

**Current implementation:**
```html
<div class="modal-backdrop is-hidden" id="attemptReviewModal">
  <div class="modal modal-wide">
    <div class="modal-header"><h2 id="attemptReviewTitle">Submission Review</h2> …
```
```js
function closeModal(id) { document.getElementById(id).style.display='none'; }
```

**Evidence:** counts from the generated pages; `grep -rn "Escape" js html-src` returns nothing; `aria-modal` appears once, on the student navigator dialog. The same repository already uses `<dialog>` correctly in `html-src/admin/modals/question-editor.html:35`.

**Root cause:** early modals predate the `<dialog>` adoption; new modals copied the old shell.

**Impact:** screen readers do not announce a dialog or its label; focus stays behind the overlay; Tab escapes to the page under the modal; Escape does nothing; focus is not restored to the opener. For an exam portal used with keyboard and assistive technology, this is a blocking usability defect.

**Recommended improvement:** convert `div.modal-backdrop` containers to `<dialog>` opened with `showModal()`; label with `aria-labelledby` pointing at the existing `h2`; keep the existing class names so CSS is unaffected; centralise open/close in one helper that saves and restores `document.activeElement`.

**Proposed code:**
```html
<dialog class="modal-backdrop" id="attemptReviewModal" aria-labelledby="attemptReviewTitle">
  <div class="modal modal-wide"> … </div>
</dialog>
```
```js
function openModal(id){ const d=document.getElementById(id); d._opener=document.activeElement; d.showModal(); }
function closeModal(id){ const d=document.getElementById(id); d.close(); d._opener?.focus(); }
```

**Proposed file location:** helper in `js/shared/ui.js`; markup in the existing modal fragments.

**Affected dependencies:** `css/common/components/modals.css` (backdrop becomes `dialog::backdrop`), every `onclick="closeModal('…')"`, focus-visible styles.

**Behavior preservation:** panels keep their layout; `is-hidden` becomes redundant for these nodes but may remain for compatibility during migration.

**Validation plan:** keyboard-only walkthrough of every modal: open with Enter, Tab cycles inside, Escape closes, focus returns to the trigger, screen reader announces the title.

**Priority:** P1.
**Estimated effort:** Medium (13 modals, one shared helper).

### Finding CQ-003: missing `h1` and div-based page titles

**Title:** The admin document has no `h1`; page and section titles are `div`s.

**Category:** HTML
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Low
**Affected files:** `html-src/admin/shell.html`, `html-src/admin/pages/*.html`, `html-src/student/pages/*.html`.

**Line references:** `admin.html` contains 0 `<h1>`, 14 `<h2>`, 10 `<h3>`; `html-src/admin/pages/dashboard.html:4` (`<div class="page-title">Overview</div>`).

**Current implementation:**
```html
<div class="page-title">Overview</div>
```

**Evidence:** heading-outline extraction on the generated pages; the student page and login page do have an `h1`.

**Root cause:** visual styling drove element choice; `.page-title` already carries the typography.

**Impact:** the document has no accessible name or top-level outline; screen-reader users navigating by heading cannot identify the page; heading levels start at `h2` and are not nested consistently.

**Recommended improvement:** render the visible page title as `h1` (keeping the `.page-title` class) inside each page, and demote the sidebar brand to a non-heading element. Do not add hidden headings.

**Proposed code:**
```html
<h1 class="page-title">Overview</h1>
```

**Proposed file location:** the nine `html-src/admin/pages/*.html` fragments.

**Affected dependencies:** `.page-title` CSS already exists; no JS reads these nodes.

**Behavior preservation:** identical visual output; one element swap per page.

**Validation plan:** heading outline shows exactly one `h1` per page and no skipped levels; visual diff unchanged.

**Priority:** P2.
**Estimated effort:** Small.

---

## 12. Duplicate code findings

| What | Locations | Assessment |
|---|---|---|
| `showToast` | `js/admin/ui.js`, `js/student/ui.js`, `js/login/ui.js` | Two are byte-identical; the login copy additionally creates the host and uses 3500 ms. The robust version should be the only one. |
| Theme engine | `js/admin/theme.js` (48 lines), `js/student/core.js:28-90` | Same eight CSS properties, same toggle logic, different storage keys. |
| `escapeHTML` | `js/shared/portal-format.js:1`, `js/branding.js:60` | Identical body; `branding.js` is an IIFE, so it cannot reuse the shared one without exposing it. |
| Question content tables | `css/pages/admin/question-editor/content.css`, `css/pages/student/exam-questions.css` | ~24 selectors, same rules, two portals. |
| `getSharedData`/`saveSharedData`/`initSharedData` | `js/admin/core.js:4-14`, `js/student/core.js:4-14` | Same names, different persistence (CQ-007). |
| `openProfileModal`/`closeModal` | `js/admin/profile.js`, `js/student/profile.js`, `js/admin/ui.js` | Page-specific today, but the modal shell is identical. |
| `questionContentTables` | `js/student/exam/runner.js:239`, `js/admin/question-bank/question-data.js:75` | Same name, **different normalisation** (raw array vs normalised objects). |

### Finding CQ-005: three toast implementations, two theme engines, two escapers

**Title:** Shared UI primitives are re-implemented per portal.

**Category:** Duplication
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Low
**Affected files:** `js/admin/ui.js`, `js/student/ui.js`, `js/login/ui.js`, `js/admin/theme.js`, `js/student/core.js`, `js/shared/portal-format.js`, `js/branding.js`.

**Line references:** `js/admin/ui.js:3-9`, `js/student/ui.js:1-9`, `js/login/ui.js:1-8`, `js/admin/theme.js:1-48`, `js/student/core.js:28-90`, `js/branding.js:60-62`.

**Current implementation:** three near-identical `showToast` bodies; two 8-property theme setters; a fourth copy of the HTML escaper inside the branding IIFE.

**Evidence:** duplicate-function scan across all 55 JS files (18 duplicate names) plus manual diff of the bodies.

**Root cause:** each portal's script list was built independently; `js/shared/` was added later for formatting only.

**Impact:** the login toast creates its own host, the other two throw if the host is absent (CQ-004) — the same bug is fixed in one copy and not the others. Theme changes must be made twice.

**Recommended improvement:** create `js/shared/ui.js` exporting `showToast` (the login implementation, which is already null-safe) and the theme setter parameterised by storage key; delete the page copies; add the file to both script lists. Move `escapeHTML` use in `branding.js` to `window.BrightFormat` exposure or accept the two-line copy (documented).

**Proposed code:**
```js
function showToast(msg, type='success') {
  let area = document.querySelector('.toast-area');
  if (!area) { area = document.createElement('div'); area.className='toast-area'; document.body.appendChild(area); }
  const t = document.createElement('div'); t.className='toast '+type; t.textContent=msg;
  area.appendChild(t); setTimeout(()=>t.remove(), 4000);
}
```

**Proposed file location:** `js/shared/ui.js`, loaded before `admin/ui.js` and `student/ui.js`.

**Affected dependencies:** every caller of `showToast` (throughout admin/student), `adminTheme`/`studentTheme` call sites, `html-src/*/scripts.html`.

**Behavior preservation:** same signature, same classes, same timing; the login copy's lazy host is a strict improvement, not a behaviour change on pages that already have a host.

**Validation plan:** trigger success/error toasts on all four pages, including paper-preview (which currently has no host); toggle theme on both portals and reload.

**Priority:** P2.
**Estimated effort:** Small.

---

## 13. Dead and unused code findings

### Finding CQ-008: unreachable branches and ignored arguments

**Title:** Several code paths cannot execute or discard their inputs.

**Category:** Dead code
**Severity:** Medium
**Confidence:** High
**Refactoring risk:** Low
**Affected files:** `js/student/submission.js`, `js/admin/core.js`.

**Line references:** `js/student/submission.js:75-86` (local grading branch), `:108-111` (`canOpenSubmittedReview`), `js/admin/core.js:238-241` (`statusBadge` fallback), `:250-252` (`addAuditEntry`).

**Current implementation:**
```js
} else {
  score = gradeSubmission(activeExam, answers);
  … hashHex = await computeSHA256(…);
}
…
function canOpenSubmittedReview() {
  if (!activeExam) return false;
  return true;
}
…
function addAuditEntry(action, entity) { renderAudit(); }
```

**Evidence:** `doSubmit` is only called from `finalSubmit` (which returns early when `activeExam.preview`) and `autoSubmit` (timer path). Reaching the `else` requires `activeExam` without `activeAttempt`, which the portal cannot produce because `startAttempt` is mandatory. `addAuditEntry` ignores both parameters across 16 call sites; the audit log is server-owned. `canOpenSubmittedReview` has one reachable value.

**Root cause:** a pre-backend local mode was left in place after server grading became authoritative; `addAuditEntry` remained after audit logging moved server-side.

**Impact:** readers cannot tell which path is real; the dead path computes a client-side score and writes a fabricated submission into the shared cache, which would corrupt local grade views if it ever ran.

**Recommended improvement:** delete the local-mode branch and `canOpenSubmittedReview`, leaving the server path; reduce `addAuditEntry` to `renderAudit()` at call sites or keep it as a one-line alias with a comment.

**Proposed code:** remove the `else` branch and the helper; inline `renderAudit()`.

**Proposed file location:** same files.

**Affected dependencies:** `gradeSubmission`, `computeSHA256`, `canOpenSubmittedReview` call sites in `submission.js`.

**Behavior preservation:** the removed branch is unreachable in the supported flow; verify preview submit and normal submit after removal.

**Validation plan:** run `backend/test/submission.test.js` and the Playwright `student-exam` spec; manually submit a preview and a real attempt.

**Priority:** P2.
**Estimated effort:** Small.

### Finding CQ-018: unused CSS surface and motion leftovers

**Title:** 52 CSS classes have no literal reference; 2 tokens are unused; 4 `transition: all` remain.

**Category:** Dead code / CSS
**Severity:** Low
**Confidence:** Medium (static search only)
**Refactoring risk:** Low
**Affected files:** `css/common/utilities/helpers.css`, `css/common/utilities/divider.css`, `css/pages/admin/records/question-review.css`, `css/pages/admin/question-editor/answers.css`, `css/common/layout/app-shell.css:74`, `css/pages/student/exam-questions.css:180`, `css/pages/login/card.css:143,225`.

**Line references:** definitions at `helpers.css:106,130,138,146,150`, `divider.css:3`; unused tokens `--navy-800`/`--navy-900` in `tokens.css`.

**Current implementation:** utility classes such as `.mb-md`, `.mb-lg`, `.input-width-md`, `.divider`, `.is-disabled` are defined but never used in markup; 20+ review/question-bank classes have no reference.

**Evidence:** class extraction from CSS compared against literal class occurrences in JS/HTML. Several names (`review-option`, `question-editor-block-head`, `multi-key-panel`) may be produced dynamically or are legacy from the previous editor, which is why confidence is Medium, not Confirmed.

**Root cause:** the editor redesign and records refactor replaced markup without removing styles.

**Impact:** ~250 lines of dead CSS and reader uncertainty about which classes are live; `transition: all` animates layout properties and can cause avoidable repaints.

**Recommended improvement:** delete in two verified batches: (1) utilities and `question-review.css` selectors proven unused; (2) remaining names after a rendered-page class audit. Replace `transition: all` with the specific properties.

**Proposed code:**
```css
transition: background-color .12s, border-color .12s, color .12s;
```

**Proposed file location:** in place.

**Affected dependencies:** none for unused classes; confirm dark-mode and hover states for the transition edit.

**Behavior preservation:** build hash changes only; cascade snapshot should be identical.

**Validation plan:** `build-html.py --check`, generated-page class diff, visual spot check of hover states.

**Priority:** P3.
**Estimated effort:** Small–Medium.

---

## 14. Inefficient logic findings

No algorithmic hot spot was found in the browser code. Rendering is O(questions) per render, grouping helpers are single pass (`examQuestionGroups`), and the exam renderer indexes answer maps before use.

Two smaller observations, kept as informational rather than numbered findings:

- `js/admin/core.js:49-57` (`showPage`) detects the current page by reading `getComputedStyle` on every `#page-*` node. An `aria-current`/active-class check would avoid layout reads on each navigation, but navigation is user-paced; this is not a measurable problem.
- `js/student/core.js:96-106` re-syncs exams and attempts on every switch to `upcoming`/`results`, then re-renders the whole portal. Correct for freshness; it does mean three network calls per tab switch. Acceptable for a portal, worth revisiting only if a phone-network complaint appears.

**Deliberately not flagged:** repeated `apiAuthenticated()`/`isReady()` checks and server-side authorization checks are defence in depth at a trust boundary and must be preserved.

---

## 15. CSS architecture findings

Inventory: 63 files, 9,880 lines, 42 design tokens, 1,233 `var(--…)` uses, 159 literal hex colours, 10 `!important`, 4 `transition: all`, 17 breakpoint values.

| Metric | Value | Reading |
|---|---:|---|
| Selectors defined in more than one file | 50 | Mostly the question-table block (CQ-010) |
| Identical rule bodies (≥4 declarations) in multiple files | 20 | Copy drift |
| Classes with no literal reference | 52 | Candidate dead code, verify first |
| Unused tokens | 2 | `--navy-800`, `--navy-900` |
| Distinct `@media` pixel breakpoints | 17 (440–1100) | No responsive scale |
| Page-file references to `.btn` / `.input-field` | 22 / 22 | Shared components re-styled per page |
| `!important` declarations | 10 | 4 are the reduced-motion reset (legitimate), 6 are local overrides |

### Finding CQ-010: duplicated question-table styles

**Title:** The `question-content-table` presentation layer is maintained twice.

**Category:** CSS / Duplication
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** `css/pages/admin/question-editor/content.css`, `css/pages/student/exam-questions.css`.

**Line references:** the duplicated block spans roughly 20 selectors in each file (`.question-content-table`, `…-caption`, `…-scroll`, `th`, `td`, `tr.table-row-total`, `tr.table-row-section`, `tr.table-row-indent`, `td.table-cell-bold`, `… .table-answer-cell-content`, `… .table-answer-prompt`, `.table-review-answer`, `…-follow-up`).

**Current implementation:** identical declarations under identical selectors, loaded by different page indexes.

**Evidence:** cross-file selector comparison and rule-body hashing.

**Root cause:** the table renderer is shared (`js/shared/portal-format.js`) but its CSS was written per consumer.

**Impact:** a table-style change in the admin editor silently diverges from the student runner; the same question looks different in authoring and examination.

**Recommended improvement:** move the block once into `css/common/components/question-content.css` and import it from `css/common/shared.css` (both pages already load that index). Remove the per-page copies.

**Proposed code:** a straight move; no selector edits.

**Proposed file location:** `css/common/components/question-content.css`.

**Affected dependencies:** cascade order — the shared index loads before page indexes, so any page rule that intentionally overrides the table (e.g. print/review sizing) must be re-checked.

**Behavior preservation:** cascade diff of computed values for every affected selector on both pages.

**Validation plan:** compare admin editor and student runner tables for the same question; run the cascade snapshot before/after; `--check`.

**Priority:** P2.
**Estimated effort:** Medium (one move plus verification).

### Finding CQ-011: breakpoint drift

**Title:** Seventeen distinct responsive breakpoints are in use.

**Category:** CSS
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** across `css/pages/student/*` and `css/pages/admin/*`.

**Line references:** observed values 440, 480, 560, 640, 680, 700, 720, 740, 760, 768, 820, 850, 900, 980, 1100 px (plus repeated 760/720).

**Evidence:** `@media` extraction across all 63 files.

**Root cause:** breakpoints were chosen per component at authoring time.

**Impact:** components reflow at different widths; a single viewport change can produce five different layout transitions; testing matrices become unbounded.

**Recommended improvement:** adopt four documented values (e.g. 480, 768, 1024, 1280) in `tokens.css` comments, migrate the highest-traffic pages first, and stop adding new values. Do **not** mass-rewrite now: the visual risk is real and unmeasured.

**Proposed code:** none required for the policy; migration is a mechanical `@media` edit per file.

**Proposed file location:** policy documented in `CODE_QUALITY_STANDARDS.md`; edits in place.

**Affected dependencies:** any rule whose boundary sits between two old values.

**Behavior preservation:** sticky layouts must be checked at 439/440, 759/760, etc., before and after.

**Validation plan:** width sweep at the four new boundaries on the four pages.

**Priority:** P3.
**Estimated effort:** Medium.

### Finding CQ-012: shared components re-styled by pages

**Title:** Page stylesheets repeatedly restate shared component rules.

**Category:** CSS
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** `css/pages/**`.

**Line references:** 22 `.btn` references and 22 `.input-field` references outside `css/common/components/`.

**Evidence:** grep counts under `css/pages`.

**Root cause:** page-specific sizes and dark-mode overrides were added locally instead of as component modifiers.

**Impact:** a button change requires auditing 14 files; overrides win by load order rather than intent, so moving an index changes appearance.

**Recommended improvement:** convert repeated patterns into explicit modifiers on the component (`.btn-sm` already exists; add `.btn-block`, `.input-field-compact`) and delete the page-level restatements where computed values match.

**Proposed code:** modifier classes in `buttons.css` / `forms.css`; no new abstraction layer.

**Proposed file location:** `css/common/components/buttons.css`, `forms.css`.

**Affected dependencies:** markup class lists, dark-mode blocks.

**Behavior preservation:** per-selector computed-value diff; merge only where identical.

**Validation plan:** cascade snapshot on admin/student; visual spot check of toolbars, filters, modals.

**Priority:** P3.
**Estimated effort:** Medium.

---

## 16. Browser performance findings

**Measured:** none. No Lighthouse, no throttling, no long-task trace. The numbers below are request counts and raw byte sizes, which are facts, not timings.

| Page | Local CSS requests | CSS raw | JS requests | JS raw | HTML |
|---|---:|---:|---:|---:|---:|
| `index.html` | 20 | 37 KB | 13 | 46 KB | 13 KB |
| `admin.html` | 37 | 138 KB | 34 | 337 KB | 75 KB |
| `student.html` | 28 | 69 KB | 22 | 142 KB | 21 KB |
| `paper-preview.html` | 28 | 69 KB | 4 | 34 KB | 9.7 KB |

`server.js` gzips HTML/CSS/JS and marks `?v=` assets immutable, so the transfer size is materially smaller than raw. HTTP/1.1 has a per-host connection limit; 37 stylesheets and 34 scripts on one page is a request-count problem even when each file is cached.

### Finding CQ-013: unbundled payload and irrelevant stylesheets

**Title:** The admin page loads 71 local assets plus 8 font families; the paper-preview page loads all portal CSS for a single exam screen.

**Category:** Performance
**Severity:** Medium
**Confidence:** High (source-based; no timing)
**Refactoring risk:** Medium
**Affected files:** `html-src/admin/document.html`, `html-src/admin/scripts.html`, `html-src/student/document.html`, `html-src/student/exam/preview.html`, `css/pages/student.css`.

**Line references:** font request in `html-src/admin/document.html:9` (8 families, 24 weights); `paper-preview.html` stylesheet list includes `portal.css`, `review.css`, `exam-cards.css`, `access-groups.css`.

**Current implementation:** one `<link>`/`<script>` per file, all `defer`, no bundling or minification step.

**Evidence:** generated-page reference lists and on-disk sizes; `paper-preview.html` has no CSS index of its own, so it reuses the whole student index.

**Root cause:** the build expands CSS imports for cache precision and never revisited the page-level asset budget; the preview page was added by reusing the student head.

**Impact:** dozens of round trips before first interaction on a cold cache; unused portal/review CSS parsed on the preview page; 8 font families (only 2–3 are reachable through branding's `fontMap`) cost extra requests and bytes.

**Recommended improvement:** (1) trim the font request to the families the branding map can select (Inter, Poppins, Roboto, Lato, Montserrat, Merriweather, Playfair — and only the weights used); (2) give paper-preview its own minimal CSS marker list; (3) leave bundling alone unless a measurement shows it matters — the gzip + immutable caching already covers repeat visits.

**Proposed code:** a `<!-- styles: css/pages/student/exam-preview.css -->` index containing the 10 files the preview actually needs.

**Proposed file location:** `css/pages/student/exam-preview.css` (new index), `html-src/student/exam/preview-body.html` head marker (or a dedicated document fragment).

**Affected dependencies:** build `PAGES` map for `paper-preview.html`; cascade order for the preview.

**Behavior preservation:** the preview must look identical; verify computed styles for the runner, dialogs and topbar.

**Validation plan:** request-count diff before/after; preview page visual check at desktop and phone widths; `--check`.

**Priority:** P3.
**Estimated effort:** Small for fonts and preview index; Medium for anything broader.

---

## 17. File and folder organization findings

The feature folders are the strongest part of the codebase: `js/admin/question-bank/`, `js/admin/users/`, `js/student/exam/` and the matching CSS folders make ownership obvious. The build and CSS index design is also coherent and tested.

### Finding CQ-014: oversized modules

**Title:** Four files exceed 450 lines and concentrate unrelated responsibilities.

**Category:** Maintainability
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** `js/admin/question-bank/editor-templates.js` (951), `js/admin/question-bank/draft-editor.js` (896), `js/admin/groups.js` (538), `js/api/client.js` (475), `js/admin/exams.js` (461), `js/student/exam/runner.js` (460).

**Line references:** file totals; `editor-templates.js` mixes HTML templates for six question types with state reads; `draft-editor.js` mixes draft lifecycle, DOM wiring and persistence calls; `groups.js` mixes list rendering, membership editing and bulk actions.

**Evidence:** line counts and section headers; the repository's own guidance treats 500–800 as review territory and >800 as priority review.

**Root cause:** features grew by accretion; no split was ever forced because there is no module system to make splitting cheap.

**Impact:** a change to one question type scrolls past five others; merge conflicts concentrate in two files; a new contributor cannot tell which functions are the public surface.

**Recommended improvement:** split by **question format** inside `question-bank/` (e.g. `templates/single.js`, `templates/table.js`, `templates/scenario.js`) only when a format is next changed; split `groups.js` into render vs membership actions. Keep the existing entry points and global names.

**Proposed code:** none required; extraction only.

**Proposed file location:** `js/admin/question-bank/templates/`, `js/admin/groups/` (if split).

**Affected dependencies:** script lists in `html-src/admin/scripts.html` (order matters), global call sites.

**Behavior preservation:** one extraction per batch; the question-format browser spec is the regression gate.

**Validation plan:** `backend/e2e/question-formats.spec.js`, `table-answer-types.spec.js`, manual authoring of each format.

**Priority:** P3.
**Estimated effort:** Large, staged.

### Finding CQ-017: root-level stray files

**Title:** Build artefacts, symbol dumps and an unused logo sit next to the pages.

**Category:** Organization
**Severity:** Low
**Confidence:** Confirmed
**Refactoring risk:** Low
**Affected files:** `logo 2.png` (144 KB, tracked, no reference in `html-src`/`js`/`css`), `imported_symbols.txt`, `exported_symbols.txt` (tracked), `backend/.env.save`, `backend/server.log`, `docs/obsidian-vault/Untitled.canvas`.

**Line references:** n/a.

**Evidence:** `git ls-files` includes the logo and both symbol dumps; reference search finds no `logo 2` usage.

**Root cause:** one-off analysis and design files were committed during development.

**Impact:** the repository root no longer communicates "these four files are the product"; a new contributor must guess whether the dumps are load-bearing.

**Recommended improvement:** remove the unreferenced logo and symbol dumps from version control (keep locally if wanted), move `audits/` under `docs/audits/`, and confirm `.env.save`/`server.log` are ignored.

**Proposed code:** n/a.

**Proposed file location:** `docs/audits/`, root cleaned.

**Affected dependencies:** `server.js` allowlist mentions `logo 2.png` but nothing requests it; remove that entry only if the file is deleted.

**Behavior preservation:** verify no page 404s after removal.

**Validation plan:** load all four pages, check the network panel for 404s; `--check`.

**Priority:** P3.
**Estimated effort:** Small.

---

## 18. Dependency and module boundary findings

There is no dependency graph in the classical sense: classic scripts share one global lexical environment, so "imports" are temporal. The measurable consequences:

- 53 distinct functions are referenced from admin markup; 21 from student markup; 10 from paper-preview markup.
- Only five `window.*` assignments exist (`BrightAPI`, `Branding`, `BRIGHT_CONFIG`, `handleContentTableEnter`, `reviewState`), which is disciplined for a global architecture.
- 18 function names are declared in more than one file (CQ-015).
- `paper-preview.html` loads `portal-format.js`, `runner.js`, `submission.js`, `paper-preview.js` — and none of `api/*`, `student/core.js`, `student/ui.js`, `timer-autosave.js`, or `proctor.js`. `paper-preview.js` compensates by declaring no-op `queueBackendSave` and `updateProctorSession`, while `submission.js` still references `showToast`, `getSharedData`, `saveSharedData`, `session`, `initProctor`, `startAutoSubmit`-family timers. Those references are only safe because `activeExam.preview` short-circuits `doSubmit`.
- No circular CSS imports exist; the build raises `ValueError` on one.
- `js/shared/` is a one-file module while three other "shared" helpers live in page folders — the boundary is under-used, not over-engineered.

### Finding CQ-006: implicit load-order contract

**Title:** The runner's dependencies are satisfied by script order and patched with no-op shims on the preview page.

**Category:** Architecture / Reliability
**Severity:** High
**Confidence:** Confirmed
**Refactoring risk:** High
**Affected files:** `html-src/student/scripts.html`, `html-src/student/exam/preview.html`, `js/student/exam/paper-preview.js`, `js/student/submission.js`, `js/student/exam/runner.js`, `html-src/admin/scripts.html`.

**Line references:** `html-src/student/exam/preview.html:1-4`; `js/student/exam/paper-preview.js:7-8` (no-op shims); `js/student/submission.js:75-86` (globals used without guard).

**Current implementation:**
```js
// paper-preview.js
function queueBackendSave() {}
function updateProctorSession() {}
```
```html
<script defer src="js/shared/portal-format.js">…</script>
<script defer src="js/student/exam/runner.js">…</script>
<script defer src="js/student/submission.js">…</script>
<script defer src="js/student/exam/paper-preview.js">…</script>
```

**Evidence:** the four-script list versus the 22-script list in `student.html`; `runner.js` and `submission.js` reference identifiers (`showToast`, `getSharedData`, `stopProctor`, `startTimer`, `startAutoSave`, `saveSharedData`) that no loaded file on the preview defines.

**Root cause:** the preview reuses the runner by loading a subset and overriding side-effect functions after the fact.

**Impact:** any new call to a portal helper from `runner.js` throws `ReferenceError` **only** in paper preview, which is exactly the surface teachers use to approve a paper. Ordering changes silently break the runner. There is no compile-time or test signal for this class of defect.

**Recommended improvement:** make the dependency explicit: extract the runner's host interface (`saveAnswers`, `recordViolation`, `notify`, `readState`) into `js/student/exam/host.js`, and give each page a host implementation (`portal-host.js`, `preview-host.js`). The runner calls the host, never bare globals. This is a contained refactor of one module plus two small hosts.

**Proposed code:**
```js
// host contract, documented in the file header
window.ExamHost ??= {
  saveAnswers() {}, recordViolation() {}, notify() {}, getAnswers() {}
};
```

**Proposed file location:** `js/student/exam/host.js`, `js/student/exam/preview-host.js`.

**Affected dependencies:** runner call sites, both script lists, e2e student specs.

**Behavior preservation:** the portal host delegates to the existing functions; the preview host keeps today's no-ops.

**Validation plan:** open paper preview from the admin editor, answer, submit, toggle theme; run `student-exam.spec.js`; deliberately remove a helper and confirm the preview fails loudly at load rather than mid-exam.

**Priority:** P1.
**Estimated effort:** Medium.

### Finding CQ-015: same name, different behaviour

**Title:** Eighteen globally-declared function names exist in more than one file, several with divergent bodies.

**Category:** Duplication / Consistency
**Severity:** Medium
**Confidence:** Confirmed
**Refactoring risk:** Medium
**Affected files:** `js/student/data.js`, `js/admin/core.js`, `js/student/proctor.js`, `js/admin/proctor.js`, `js/student/profile.js`, `js/admin/profile.js`, `js/student/exam/runner.js`, `js/admin/question-bank/question-data.js`, `js/student/exam/paper-preview.js`, `js/student/timer-autosave.js`, `js/student/ui.js`, `js/admin/ui.js`, `js/login/ui.js`, `js/student/core.js`.

**Line references:** duplicate scan; representative: `questionContentTables` (`runner.js:239` returns raw arrays, `question-data.js:75` returns normalised objects), `normalizeViolationLimit` (two independent clamp rules), `getSharedData` (memory vs `sessionStorage`).

**Evidence:** top-level declaration scan across 55 files.

**Root cause:** per-page implementations with copy-paste naming; the global scope makes collisions invisible because only one page loads each file.

**Impact:** reading a call site does not tell you which implementation runs; a helper fixed in one portal stays broken in the other (`grades.js` escaping is a past example); move a file between script lists and behaviour changes silently.

**Recommended improvement:** rename page-local helpers with a page prefix (`adminStatusBadge`, `studentStatusBadge`) or, where behaviour is genuinely shared, move one implementation to `js/shared/` and delete the other. Start with the pairs whose bodies differ (`questionContentTables`, `normalizeViolationLimit`).

**Proposed code:** `function studentQuestionContentTables(...)` / `function adminQuestionContentTables(...)` until consolidated.

**Proposed file location:** in place, then `js/shared/`.

**Affected dependencies:** call sites in each portal only; script lists.

**Behavior preservation:** one rename batch per portal, verified by syntax check and page load.

**Validation plan:** `npm run lint`, load each page, compare question table rendering (admin preview vs student runner).

**Priority:** P2.
**Estimated effort:** Medium.

---

## 19. Component architecture findings

| Component | Implementations | Verdict |
|---|---|---|
| Sidebar/nav | `admin/shell.html`, `student/shell.html` | Two copies by design (different links); shared CSS. Fine. |
| Modal shell | 3 `<dialog>` in admin, 9 div backdrops in admin, 3 in student, 2 in preview | Inconsistent; unify on `<dialog>` (CQ-002). |
| Toast | 3 JS copies, 3 markup hosts | Consolidate (CQ-005). |
| Badges | `statusBadge` (admin), `.badge` classes | Shared CSS, page-local helper; acceptable. |
| Empty states | `.empty-state` component + literal `<tr class="table-empty">` strings in 8 renderers | Component exists but tables bypass it; informational. |
| Buttons | 89 in admin, 26 in student | Native `button` everywhere, no icon-only unlabeled control found. Good. |
| Forms | shared `.input-field`, real `<label for>` throughout | Strong; only 1 admin input lacks a direct label association. |
| Cards/tables | shared components + page modifiers | Over-modified (CQ-012). |
| Loading states | literal "Loading…" rows and spinners | Duplicated strings; low value to abstract now. |

Only one genuinely reusable missing component is warranted: the **dialog controller** (open/close/focus/Escape). Everything else is either already shared or legitimately page-specific.

---

## 20. Accessibility findings

Assessed from markup and JS; **not** verified with a screen reader or keyboard session.

### Finding CQ-019: focus and keyboard gaps

**Title:** Focus indicators exist for form controls only; div-based buttons ignore Space; no modal focus management.

**Category:** Accessibility
**Severity:** Medium
**Confidence:** High
**Refactoring risk:** Medium
**Affected files:** `css/common/components/buttons.css`, `css/common/components/cards.css`, `css/common/components/modals.css`, `html-src/admin/shell.html`, `html-src/student/shell.html`, `html-src/student/exam/runner.js`.

**Line references:** `focus-visible` occurs twice in `forms.css` and zero times in `buttons.css`/`cards.css`/`modals.css`; `html-src/admin/shell.html:5` and `:52` use `role="button"` with `onkeydown` handling Enter only; `runner.js:15` renders `div role="button" tabindex="0" aria-pressed` for answer options.

**Current implementation:**
```html
<div class="sidebar-brand" role="button" tabindex="0"
     onclick="goDashboard()" onkeydown="if(event.key==='Enter')goDashboard()">
```

**Evidence:** counts above; no `Escape` listener anywhere; no `Space` handling for the synthetic buttons.

**Root cause:** a global focus ring was assumed but only form controls defined one; synthetic buttons were built from divs to avoid native styling.

**Impact:** keyboard users lose their position when a modal opens or closes; Space does nothing on controls announced as buttons; sidebar entries may have no visible focus ring. WCAG 2.2 AA 2.1.1/2.4.7/2.4.11 concerns.

**Recommended improvement:** add one global `:focus-visible` rule using the existing `--focus-ring` token; replace synthetic buttons with real `<button>` (the CSS already styles `.nav-item`/`.option-item`); add Space alongside Enter only where a real button cannot be used; handle Escape in the dialog controller.

**Proposed code:**
```css
:where(button, a, [tabindex]):focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
```

**Proposed file location:** `css/common/foundation/tokens.css` or a new `base/focus.css` imported by `shared.css`.

**Affected dependencies:** any `outline: none` rules; dark-mode ring colour.

**Behavior preservation:** only focus appearance and key handling change.

**Validation plan:** keyboard-only pass on login, admin nav, modal open/close, answer selection; contrast of the ring against both themes.

**Priority:** P2.
**Estimated effort:** Small–Medium.

**Also observed, lower priority:** `role="main"` on a `div` in the login page; `aria-live` is present for marks summary, result count, toasts (4 + 3 + 1) which is good; `prefers-reduced-motion` is honoured in `tokens.css` and two exam files but not for the three remaining `transition: all`; `sr-only` labels are used for icon-only toolbar inputs (good); no duplicate IDs (good); all `<img>` elements carry `alt` (verified by inspection of the fragments).

---

## 21. Security and reliability observations

- **XSS posture:** `escapeHTML`/`escapeAttr` are used at 40+ interpolation points, including exam titles, student names, options and remarks. `grades.js` now escapes both missed and completed student rows (the older audit's finding is fixed in this tree). The remaining raw interpolations are identifier values (CQ-009), which are server-generated UUIDs — low practical risk, but the pattern is a sink if the generator ever changes.
- **CSRF:** `js/api/http.js` fetches a token and attaches `X-CSRF-Token` to unsafe methods, exempting auth bootstrap paths. Cache invalidation on a 403 is correct. No weakness found.
- **Session storage:** `sessionStorage` holds a cached copy of exams/submissions for the student portal. It is cleared on logout and on admin load. No tokens are stored; the older `ces_session` removal is vestigial.
- **CSP:** see CQ-001 — the configured `script-src 'self'` cannot be applied to the documents as written.
- **Hidden API assumptions:** `js/api/client.js` treats a `200` without `ok`/`savedAt` as a save failure (good); it does not set a request timeout, so a hung save is bounded only by the browser. `flushFinalSave` retries in a `while` loop guarded by `pendingSave`; no infinite-loop guard if the server keeps failing without throwing. Flagged as a reliability risk to review alongside CQ-008, not as a confirmed defect.
- **Console noise:** `console.warn('Using local grade data:', e.message)` in `grades.js` and `console.error` in `student/core.js` are development diagnostics that remain in production code. Informational.
- **`server.js`:** allowlist regex plus `realpath` comparison prevents traversal; gzip and cache headers are correct; only `GET`/`HEAD`. No issue found. It is a second surface that must be kept in sync with the build's page list.

This review does not establish that the application is free of security defects.

---

## 22. File-by-file assessment

| File | Primary responsibility | LOC | Issues | Cohesion | Placement | Recommended action | Risk |
|---|---|---:|---|---|---|---|---|
| `scripts/build-html.py` | Assemble pages, hash CSS | 95 | None material | High | Correct | Keep unchanged | — |
| `server.js` | Local static host | 96 | Duplicates page list | Medium | Correct | Keep; consider header parity | Low |
| `html-src/admin/shell.html` | Admin chrome | 54 | 14 inline handlers, div buttons | Medium | Correct | CQ-001/019 | Low |
| `html-src/admin/document.html` | Head, 8 font families | 10 | Excess fonts | High | Correct | CQ-013 | Low |
| `html-src/admin/modals/question-editor.html` | Editor dialog | 82 | Div modal, 13 handlers | Medium | Correct | CQ-001/002 | Medium |
| `html-src/admin/pages/branding.html` | Branding studio | 342 | Largest fragment; 16 handlers | Medium | Correct | Watch size | Low |
| `html-src/student/exam/preview.html` | Preview script list | 5 | Implicit dependencies | Low | Correct | CQ-006 | High |
| `js/admin/core.js` | Admin bootstrap, data cache | 252 | In-memory store, ignored args | Medium | Correct | CQ-007/008 | Medium |
| `js/admin/ui.js` | Toast/modal | 9 | Duplicate, unsafe host | Low | Correct | CQ-005 | Low |
| `js/admin/theme.js` | Admin theme | 48 | Duplicate engine | High | Correct | CQ-005 | Low |
| `js/admin/grades.js` | Grade tables/chart | 267 | Inline ID interpolation | Medium | Correct | CQ-009 | Low |
| `js/admin/exams.js` | Exam management | 461 | Mixed render/actions | Medium | Needs review | CQ-014 | Medium |
| `js/admin/groups.js` | Access groups | 538 | 12 `innerHTML` sites | Medium | Needs decomposition | CQ-014 | Medium |
| `js/admin/question-bank/editor-templates.js` | Six format templates | 951 | God file | Low | Needs decomposition | CQ-014 | Medium |
| `js/admin/question-bank/draft-editor.js` | Draft lifecycle + DOM | 896 | God file | Low | Needs decomposition | CQ-014 | Medium |
| `js/admin/question-bank/question-data.js` | Question normalisation | 200+ | Name collision | Medium | Correct | CQ-015 | Medium |
| `js/api/http.js` | Fetch + CSRF | 66 | No timeout | High | Correct | Keep; note timeout | Low |
| `js/api/client.js` | API surface | 475 | Large but uniform | High | Correct | Acceptable for now | Low |
| `js/student/core.js` | Student bootstrap, theme, state | 200 | Duplicate theme/store | Medium | Correct | CQ-005/007 | Medium |
| `js/student/exam/runner.js` | Question rendering/answers | 460 | Host globals, inline handlers | Medium | Correct | CQ-006/001 | High |
| `js/student/submission.js` | Submit flow | 137 | Dead local branch | Medium | Correct | CQ-008 | Medium |
| `js/student/timer-autosave.js` | Timer + save loop | 74 | Sound; small | High | Correct | Keep unchanged | — |
| `js/student/exam/paper-preview.js` | Preview host | 48 | No-op shims | Medium | Correct | CQ-006 | High |
| `js/shared/portal-format.js` | Escaping + formatters | 105 | Under-used as shared module | High | Correct | Extend | Low |
| `js/branding.js` | Runtime branding | 201 | Duplicate escaper | High | Correct | CQ-005 | Low |
| `css/common/foundation/tokens.css` | Tokens + reduced motion | 152 | 2 unused tokens | High | Correct | CQ-018 | Low |
| `css/common/components/buttons.css` | Buttons | 176 | No `:focus-visible` | High | Correct | CQ-019 | Low |
| `css/pages/admin/exams.css` | Exam page | 422 | One `!important`, 12 breakpoints context | Medium | Correct | CQ-011 | Low |
| `css/pages/admin/question-editor/refinements.css` | Editor layering | 764 | Largest CSS; layering file | Medium | Correct | Document layering | Medium |
| `css/pages/admin/question-editor/content.css` | Content tables | 601 | Duplicated with student | Medium | Needs consolidation | CQ-010 | Medium |
| `css/pages/student/exam-questions.css` | Runner questions | 332 | Duplicated with admin | Medium | Needs consolidation | CQ-010 | Medium |
| `css/pages/student.css` | Student index | 19 | Preview reuses it whole | High | Correct | CQ-013 | Low |
| `css/pages/admin/analytics.css` | Shared analytics | 115 | Small, coherent | High | Correct | Keep | — |
| `backend/test/*` (10 files) | Node tests | — | Not in CI | High | Correct | CQ-016 | Medium |
| `backend/e2e/*` (9 specs) | Browser specs | — | Not in CI | High | Correct | CQ-016 | Medium |

---

## 23. Healthy implementations worth preserving

1. **The fragment + build model.** One ordered list per page, explicit CSS markers, content-hashed URLs, and a `--check` mode with a test. Do not replace it with a bundler for its own sake.
2. **CSS index cascade.** Each index documents order; local imports are expanded only when the file is a pure index, and conditional imports are left to the browser. This is a deliberate, working design.
3. **Design tokens.** 42 tokens, 1,233 uses, dark mode driven by `data-theme`, branding writing tokens at runtime. The system is real, not decorative.
4. **The API client.** One bridge, CSRF handling, normalisers, acknowledgement validation (`ok`/`savedAt`), typed via JSDoc in `client.js`. The right shape for this stack.
5. **Autosave/submit discipline.** Server deadline authoritative, `flushFinalSave` awaits in-flight saves, submit retries preserve local answers, timer stops only after acknowledged finalisation. This was previously audited and is well built today.
6. **Escaping culture.** A shared escaper used at 40+ interpolation points; the grades XSS from the earlier audit is fixed.
7. **No duplicate IDs, no inline styles, no unused dependencies.** The HTML is cleaner than most hand-built multi-page apps.
8. **`server.js`.** Small, correct path handling, gzip, immutable caching, strict methods.
9. **Test assets already exist** — 10 Node test files, 9 Playwright specs, 2 build tests — even though CI ignores most of them.

---

## 24. Professional code quality scorecard

Rubric: 0–2 severe, 3–4 poor, 5–6 functional but needs work, 7–8 good, 9 excellent, 10 exceptional within scope.

| Category | Weight | Score | Weighted | Evidence and deduction |
|---|---:|---:|---:|---|
| HTML structure and semantics | 10% | 6 | 0.60 | Valid structure, no duplicate IDs, real forms/tables; div-heavy, no `h1` in admin, div modals, page titles as divs. |
| Code efficiency and simplicity | 15% | 6 | 0.90 | Rendering is linear and readable; dead branches and implicit globals reduce clarity; no algorithmic waste found. |
| Duplicate and redundant code | 10% | 5 | 0.50 | Three toasts, two theme engines, two escapers, duplicated table CSS, 18 duplicate names. |
| Dead code management | 10% | 5 | 0.50 | Unreachable submit branch, 52 unreferenced classes, 2 unused tokens, vestigial session keys. |
| File and folder organization | 15% | 8 | 1.20 | Feature folders and indexes are genuinely good; root stray files and two >850-line modules. |
| Modularity and dependency management | 10% | 4 | 0.40 | No module boundary; load order is the contract; preview patches missing scripts. |
| CSS architecture | 5% | 7 | 0.35 | Tokens, indexes, documented cascade; duplication and 17 breakpoints. |
| Browser performance | 10% | 5 | 0.50 | 71 assets on admin, 28 CSS on preview, 8 font families; **no measurement**. |
| Accessibility | 5% | 4 | 0.20 | Labels and live regions present; modals, focus, Escape and Space gaps. |
| Reliability and security-related quality | 5% | 6 | 0.30 | Escaping and CSRF strong; CSP unrealisable; preview fragility; no fetch timeout. |
| Naming and consistency | 5% | 6 | 0.30 | Clear feature names; global collisions and `showPage`/`is-hidden` inconsistencies. |
| **Total** | **100%** | — | **5.75** | **5.8 / 10 — functional but requires meaningful improvement.** |

Unassessed: real rendering performance, cross-browser behaviour, screen-reader output, backend correctness. Scores reflect only inspected frontend scope and should not be read as an industry certification.

---

## 25. Proposed target architecture

Keep the page-based, framework-free architecture. The target changes are local, not structural:

```text
html-src/                     unchanged assembly model
  admin/ student/ login/ shared/
    shared/toast-host.html      one toast host fragment per page set

js/
  shared/
    portal-format.js            existing formatters (unchanged)
    ui.js                       showToast + dialog controller (open/close/focus/Escape)
    theme.js                    theme setter parameterised by storage key
  audit/  (unchanged)
  student/exam/
    host.js                     runner's host contract
    portal-host.js              real saves/proctor
    preview-host.js             preview no-ops
  admin/                       feature folders unchanged

css/
  common/
    components/question-content.css   single owner of the table block
    foundation/focus.css              one focus-visible rule
  pages/                        indexes unchanged; page-preview.css added
```

What changes, why, and the risks:

| Change | Why | Files | Risk | Verification |
|---|---|---|---|---|
| `js/shared/ui.js` | Remove three toast copies; fix missing host | `admin/ui.js`, `student/ui.js`, `login/ui.js`, script lists | Low | Toast on all 4 pages |
| `js/shared/theme.js` | One engine, two storage keys | `admin/theme.js`, `student/core.js` | Low | Theme persists per portal |
| Dialog controller | Role, focus, Escape, return focus | `js/shared/ui.js`, modal fragments, `modals.css` | Medium | Keyboard run-through |
| `host.js` + two hosts | Remove load-order shims | runner, submission, preview page | High | Preview prompts, e2e |
| Shared table CSS | Stop divergence | both table CSS files, `shared.css` | Medium | Cascade diff |
| Preview CSS index | Stop loading portal CSS | new index, build map | Low | Request count + visuals |

Explicitly **not** proposed: SPA conversion, a component framework, TypeScript migration, a bundler, a state library, a CSS preprocessor, or splitting the backend. None is justified by the evidence, and each would raise risk during exam windows.

---

## 26. File relocation and consolidation mapping

| Current location | Proposed location | Action | Reason | Risk |
|---|---|---|---|---|
| `js/admin/ui.js`, `js/student/ui.js`, `js/login/ui.js` | `js/shared/ui.js` | Consolidate | One toast implementation, null-safe host | Low |
| `js/admin/theme.js`, theme block in `js/student/core.js` | `js/shared/theme.js` | Consolidate | Same eight properties, two copies | Low |
| `js/student/exam/paper-preview.js` no-op shims | `js/student/exam/preview-host.js` | Extract | Make the host contract explicit | Medium |
| `runner.js` direct portal calls | `js/student/exam/host.js` | Extract | Remove load-order dependency | High |
| `css/pages/admin/question-editor/content.css` table block | `css/common/components/question-content.css` | Move | Single owner for shared renderer | Medium |
| `css/pages/student/exam-questions.css` table block | same | Remove after move | Duplicate | Medium |
| `css/pages/student.css` (used by preview) | `css/pages/student/exam-preview.css` | Extract index | Preview needs 10 files, not 28 | Low |
| `audits/` | `docs/audits/` | Relocate | Documentation belongs under `docs/` | Low |
| `logo 2.png`, `imported_symbols.txt`, `exported_symbols.txt` | delete from VCS | Remove | No references found | Low |
| `js/admin/question-bank/editor-templates.js` | `js/admin/question-bank/templates/` | Split (staged) | 951 lines, six formats | Medium |
| `js/admin/groups.js` | `js/admin/groups/` | Split (staged) | Rendering vs membership | Medium |
| `css/**` (no change) | — | Keep | Index design is correct | — |

Every move must update `html-src/*/scripts.html` and, for CSS, the relevant index. No build change is required for JS.

---

## 27. Prioritized refactoring roadmap (summary)

Full detail, dependencies and rollback are in `REFACTORING_ROADMAP.md`.

| Phase | Work | Depends on | Acceptance |
|---|---|---|---|
| A — Baseline | Record git state, run build/`--check`/lint/39 tests, capture the 4 pages' known-good behaviour | — | Commands green; baseline note committed with the work branch |
| B — Low-risk cleanup | Toast consolidation, theme consolidation, dead submit branch, unused tokens/classes, root stray files | A | Build + lint + toast/theme checks |
| C — Duplication | Shared table CSS, rename divergent globals, `.btn` modifiers | B | Cascade snapshot; admin/student table parity |
| D — Structural | Dialog controller + `<dialog>` conversion, host contract, preview CSS index | B, C | Keyboard modal test; preview e2e |
| E — Performance | Font subset, preview stylesheet list; only then consider bundling | D | Request-count diff, no visual change |
| F — Validation | Full Node tests, Playwright, keyboard/a11y pass, width sweep, submit/autosave regression | B–E | All green or documented |
| G — Prevention | CI runs lint/tests/build-check; document boundaries; PR checklist | A | A deliberately broken branch fails CI |

---

## 28. Testing and regression strategy

| Risk area | Test | Current status |
|---|---|---|
| Page assembly / CSS hashes | `python3 scripts/build-html.py --check`, `scripts/test_build_html.py` | Passing (verified) |
| JS syntax across ports | `npm run lint` (122 files) | Passing (verified) |
| Formatting/escaping | `backend/test/portal-format.test.js` | 39 tests passing across 3 files (verified) |
| Autosave/submit contract | `backend/test/autosave*.test.js`, `submission.test.js` | Present; requires `DATABASE_URL`; not run here |
| Question authoring formats | `backend/e2e/question-formats.spec.js`, `table-answer-types.spec.js` | Present; not run here |
| Student exam flow | `backend/e2e/student-exam.spec.js` | Present; not run here |
| Static host allowlist/traversal | `backend/test/static-server.test.js` | Present; not run here |
| Modals/keyboard | Manual keyboard protocol (open, Tab, Escape, focus return) | No automation exists; add a small Playwright keyboard spec |
| Preview/portal parity | Manual: same question in editor preview and runner | Add a screenshot comparison only if it becomes a recurring defect |

For each refactoring batch: run `build-html.py --check`, `npm run lint`, the affected Node test file, and the affected Playwright spec. Do not weaken an assertion to make a batch pass.

---

## 29. Risks and unresolved uncertainties

1. **No runtime evidence.** Performance findings are request-count and byte facts; no timing claims are made. A Lighthouse run on a cold cache could reorder the priorities in Phase E.
2. **Dynamic class names.** The 52 "unused" CSS classes are a static-search result. Some may be composed at runtime (`class="badge ${gc} …"`). Removal requires a rendered-page class audit, not a grep.
3. **Inline handler removal touches every interactive control.** A missed `event.preventDefault` changes behaviour. Stage by page, keep the old attributes until the delegated path is exercised.
4. **`<dialog>` conversion changes stacking and `::backdrop`.** The current backdrop is an element with `position: fixed`; native modal dialogs create a top layer. Print and nested-dialog behaviour (the question editor already nests a `<dialog>`) need explicit checks.
5. **The exam window is a hard constraint.** Autosave, timer and submission code must not be refactored during an active window, and `flushFinalSave` must keep its acknowledgement semantics.
6. **The admin and student pages do not share state.** Any consolidation of `getSharedData` must preserve the current difference (memory vs sessionStorage) or deliberately change it with product sign-off; a silent change alters refresh behaviour.
7. **`server.js` and the build's page list can drift.** Adding a page requires editing `PAGES` in both files.
8. **Outstanding from earlier audits:** the owner decisions on the F-01…F-24 security register remain open; this report does not re-adjudicate them.

---

## 30. Final engineering recommendations

1. **Do not change the architecture.** The page/fragment/index model is appropriate, tested and cheap to reason about. The defects are local.
2. **Fix the preview dependency first (CQ-006).** It is the highest-consequence fragility: teachers approve papers through that page, and its correctness currently depends on which globals happen to be short-circuited.
3. **Give the browser layer three small shared modules** (`ui.js`, `theme.js`, the exam host). This removes the largest duplication and the worst implicit contract without a module-system migration.
4. **Adopt `<dialog>` and one dialog controller.** The repository already contains the correct pattern; propagate it and delete the div shell.
5. **Make the CSP real.** Delegated `data-action` handlers, then a page-level `script-src 'self'` in `server.js` and the CDN. Until then, the policy in `backend/src/app.js` describes an intention the frontend cannot satisfy.
6. **Add the checks you already own to CI.** `npm run lint`, `node --test`, `build-html.py --check` and one Playwright spec on pull requests would have caught several of these classes of defect before review.
7. **Delete before abstracting.** Unreachable branches, unused classes, unused fonts and unused assets are cheaper wins than any new layer.
8. **Measure before optimising.** Request counts justify the font and preview-stylesheet trims; they do not justify a bundler. Take a Lighthouse baseline before Phase E.

The frontend is in better shape than its file count suggests: the structure is deliberate, the CSS system is real, the API bridge is disciplined, and the exam-critical save/submit path is thoughtfully built. The gap to "production-professional" is not architectural sophistication; it is enforcing the boundaries the codebase already implies.
