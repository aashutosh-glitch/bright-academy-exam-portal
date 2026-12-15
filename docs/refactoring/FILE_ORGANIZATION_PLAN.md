# File Organization Plan

Companion to `CODEBASE_FRONTEND_ARCHITECTURE_AUDIT.md` and `REFACTORING_ROADMAP.md`.
This plan preserves the existing page/fragment/index architecture. It relocates and consolidates; it does not introduce a new pattern.

---

## 1. Principles

1. **A file's folder states its owner.** Page-specific code lives under `css/pages/<page>/<feature>` and `js/<role>/<feature>/`; anything used by two roles lives in `css/common` or `js/shared`.
2. **An index is a manifest, not a dumping ground.** Files under `css/common/shared.css`, `css/pages/admin.css`, `css/pages/student.css` and `css/pages/login.css` contain only `@import` lines (plus a header comment). The build hashes and expands them.
3. **Fragments are ordered, not named, into place.** `scripts/build-html.py` `PAGES` is the single source of document order. A new fragment must be added there and nowhere else.
4. **Script lists are dependency declarations.** `html-src/*/scripts.html` order is the load contract until Phase D2. Adding a JS file means adding it to the correct list in the correct position.
5. **One owner per shared component.** A renderer shared by both portals (`question-content-table`, matrix) has exactly one stylesheet, in `css/common/components/`.
6. **No new top-level folders without a second file to justify them.** `js/shared/` earns its place only once it holds more than formatting (Phase B/D).

---

## 2. Target structure

```text
.
├── index.html  admin.html  student.html  paper-preview.html
├── html-src/
│   ├── login/            document, brand-panel, sign-in, create-account, scripts
│   ├── admin/
│   │   ├── document.html  shell.html  scripts.html
│   │   ├── pages/         dashboard, exams, question-bank, students, proctoring,
│   │   │                  grades, audit, branding
│   │   └── modals/        profile, exam-editor, access-groups, question-editor,
│   │                      review-settings, users, attempt-review
│   ├── student/
│   │   ├── document.html  shell.html  scripts.html  profile.html  review.html
│   │   ├── pages/         dashboard, exams, results
│   │   └── exam/          runner, runner-dialogs, dialogs, instructions, preview
│   └── shared/            portal-end.html, toast-host.html          [new]
├── css/
│   ├── common/
│   │   ├── shared.css
│   │   ├── foundation/    tokens.css, focus.css                     [new]
│   │   ├── components/    badges, buttons, cards, checkbox, empty-state, forms,
│   │   │                  matrix, modals, profile, progress, tables, toasts,
│   │   │                  question-content.css                      [new]
│   │   ├── layout/        app-shell.css
│   │   └── utilities/     divider.css, helpers.css
│   └── pages/
│       ├── admin.css  student.css  login.css
│       ├── admin/         feature folders (unchanged)
│       ├── login/         card, hero, responsive, visibility
│       └── student/       exam-preview.css                          [new index]
├── js/
│   ├── api/               http, client, payloads, *-normalizers
│   ├── shared/            portal-format.js, ui.js, theme.js          [new]
│   ├── login/             state, auth, create-account, ui, auto-redirect
│   ├── admin/             feature folders (unchanged; question-bank templates/ [new])
│   └── student/
│       ├── core, ui, data, dashboard, results, profile, review, ...
│       └── exam/          state, entry, runner, host.js, portal-host.js,
│   │                      preview-host.js, paper-preview.js
├── scripts/               build-html.py, test_build_html.py
├── backend/               unchanged (separate package)
└── docs/
    ├── audits/            moved from /audits
    └── obsidian-vault/    unchanged
```

Folders are only added when the roadmap phase that creates them is executed. No empty placeholders.

---

## 3. Current-to-proposed mapping

| Current location | Proposed location | Action | Reason | Risk |
|---|---|---|---|---|
| `js/admin/ui.js` `showToast` | `js/shared/ui.js` | Consolidate | Two byte-identical copies plus a robust third | Low |
| `js/student/ui.js` `showToast` | `js/shared/ui.js` | Consolidate | Same | Low |
| `js/login/ui.js` `showToast` | `js/shared/ui.js` | Consolidate (keep its lazy-host behaviour) | It is the only null-safe copy | Low |
| `js/admin/theme.js` | `js/shared/theme.js` | Consolidate | Same eight properties as the student copy | Low |
| `js/student/core.js` theme block | `js/shared/theme.js` | Extract | Duplicate engine | Low |
| `js/student/exam/paper-preview.js` no-op shims | `js/student/exam/preview-host.js` | Extract | Makes the runner contract explicit | Medium |
| `runner.js` calls to portal globals | `js/student/exam/host.js` | Extract interface | Removes load-order dependency | High |
| `js/admin/question-bank/editor-templates.js` | `js/admin/question-bank/templates/*.js` | Split by question format | 951 lines, six formats | Medium |
| `js/admin/groups.js` | `js/admin/groups/render.js`, `membership.js` | Split by responsibility | Render + membership + bulk actions in one file | Medium |
| `js/branding.js` `escapeHTML` | `js/shared/portal-format.js` (reuse) | Consolidate | Identical escaper in an IIFE | Low |
| `css/pages/admin/question-editor/content.css` table block | `css/common/components/question-content.css` | Move | Shared renderer needs one stylesheet | Medium |
| `css/pages/student/exam-questions.css` table block | same | Remove after move | Duplicate of the above | Medium |
| `css/pages/student.css` (used by preview) | `css/pages/student/exam-preview.css` | Extract index | Preview needs ~10 files, not 28 | Low |
| `html-src/*/toast` host markup (3 places) | `html-src/shared/toast-host.html` | Extract fragment | One host per page set | Low |
| `audits/` | `docs/audits/` | Relocate | Documentation belongs under `docs/` | Low |
| `logo 2.png` | delete from VCS | Remove | 144 KB, no reference | Low |
| `imported_symbols.txt`, `exported_symbols.txt` | delete from VCS | Remove | One-off analysis dumps | Low |
| `backend/.env.save`, `backend/server.log` | ignore / delete locally | Clean | Must never be committed | Low |
| `docs/obsidian-vault/Untitled.canvas` | delete or file | Clean | Unnamed scratch file | Low |

---

## 4. File-level responsibility rules

| Artifact | Belongs in | Does not belong |
|---|---|---|
| Page skeleton, shell, navigation | `html-src/<role>/shell.html` | Repeated inside page fragments |
| Modal markup | `html-src/<role>/modals/<name>.html` (admin) or the page that owns it (student) | Inline inside a page body |
| One page's body | `html-src/<role>/pages/<page>.html` | Shared between two pages |
| Shared fragment (toast host, portal end) | `html-src/shared/` | Duplicated in each page |
| Design tokens, reset, focus base | `css/common/foundation/` | Page files |
| Reusable visual component | `css/common/components/` | `css/pages/` |
| One feature's presentation | `css/pages/<role>/<feature>.css` or its folder | `css/common/` |
| Helper class with a single rule | `css/common/utilities/` | Page files |
| API transport, CSRF, normalisation | `js/api/` | Page scripts |
| Cross-role UI primitive (toast, dialog, theme) | `js/shared/` | Each role's folder |
| One role's feature logic | `js/<role>/<feature>/` | `js/shared/` |
| A page's bootstrap and auth gate | `js/<role>/core.js` | A feature module |
| Development tooling | `scripts/` | Repo root |
| Audit/report documents | `docs/audits/` | Repo root or `audits/` |

**God-file triggers (review, not automatic split):** >800 lines, more than one section header for unrelated domains, or more than one reason to change. `editor-templates.js` (951) and `draft-editor.js` (896) meet the trigger; split only when the file is next modified.

---

## 5. Naming conventions

### Files

| Kind | Convention | Examples |
|---|---|---|
| HTML fragment | lowercase, hyphenated, feature or role noun | `question-editor.html`, `access-groups.html` |
| CSS index | `<page>.css` | `admin.css`, `student.css` |
| CSS feature | lowercase, hyphenated, matches the feature folder | `exam-questions.css`, `question-bank/questions.css` |
| JS module file | lowercase, hyphenated, role/feature noun | `bulk-import.js`, `timer-autosave.js` |
| Build/test script | `kebab-case.py` | `build-html.py`, `test_build_html.py` |
| Report | `UPPER_SNAKE.md` for deliverables, `topic-YYYY-MM-DD.md` for dated audits | `performance-2026-12-03.md` |

### Identifiers

| Kind | Convention | Note |
|---|---|---|
| Global JS function | `camelCase`, role-prefixed when page-local | `adminStatusBadge`, `studentStatusBadge`; unprefixed only for genuinely shared or classic entry points (`showPage`, `logout`) |
| Shared module function | `camelCase`, no prefix | `showToast`, `openModal`, `applyTheme` |
| CSS class | `kebab-case`, component-scoped | `.question-content-table`, `.review-score-banner` |
| CSS modifier | component + state suffix | `.is-hidden`, `.btn-sm`, `.badge-green` |
| CSS token | `--kebab-case` | `--red-500`, `--focus-ring` |
| HTML id | `camelCase` | `questionModal`, `dashTotalExams` |
| Data attribute | `data-kebab-case` | `data-action`, `data-option-key` |
| Storage key | `ba_<scope>_<name>` | `ba_admin_theme_mode`, `ba_shared_data` |

Ambiguous names that exist and are acceptable in context: `core.js` (page bootstrap), `ui.js` (DOM primitives), `state.js` (module-local state), `helpers.css` (single-rule utilities). Do not rename them for cosmetics. Names to avoid in new code: `utils`, `misc`, `common2`, `temp`, `new`, `final`, `handler`.

---

## 6. Folder boundaries and allowed dependencies

```text
login  ──► api, shared, branding
admin  ──► api, shared, branding
student ─► api, shared, branding
        student/exam ──► shared, api (through host in target state)
```

- `js/shared/` must not depend on `js/admin/`, `js/student/` or `js/login/`.
- `js/api/` must not depend on any page module.
- `css/common/` must not reference classes that only exist on one page.
- A page index may import common components and its own feature files; it must not import another page's index.
- `html-src/shared/` fragments may not contain scripts or page-specific ids.

Violations today: `js/student/exam/runner.js` depends on portal globals (Phase D2); `css/pages/admin/question-editor/content.css` and `css/pages/student/exam-questions.css` both own the shared table component (Phase C1).

---

## 7. Migration order and verification

| Step | Move/change | Verify |
|---|---|---|
| 1 | Move `audits/` → `docs/audits/`; delete unreferenced root files | All pages load; no 404 |
| 2 | Add `js/shared/ui.js`, `theme.js`; update 4 script lists | Toast + theme on all pages |
| 3 | Add `html-src/shared/toast-host.html` where a host is missing | Toast renders on paper-preview |
| 4 | Move table CSS to `css/common/components/` | Cascade snapshot, admin/student table parity |
| 5 | Add `css/pages/student/exam-preview.css` | Preview request count and visuals |
| 6 | Add exam host modules; update preview and student script lists | Preview answers, portal autosave, e2e |
| 7 | Split `editor-templates.js` / `groups.js` (opportunistic) | Question-format and group workflows |

Every step: `python3 scripts/build-html.py --check`; JS steps also `cd backend && npm run lint`.

**Verification limits:** no file move in this plan has been executed; the mapping is a proposal. Visual parity must be checked in a browser before and after each CSS relocation, and the exam path must be exercised after the host extraction.
