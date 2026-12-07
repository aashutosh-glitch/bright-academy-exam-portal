# Code Quality Standards — Frontend

Companion to `CODEBASE_FRONTEND_ARCHITECTURE_AUDIT.md`, `REFACTORING_ROADMAP.md` and `FILE_ORGANIZATION_PLAN.md`.
These standards describe the conventions the codebase already follows and the few it should adopt. They are review criteria, not a rewrite mandate.

---

## 1. Architectural contract

The frontend is a **multi-page application with no runtime framework**. Four generated pages, ordered HTML fragments, plain CSS indexes, classic deferred scripts.

- Keep the page/fragment/index model. Do not introduce a client router, SPA shell, component framework, bundler or CSS preprocessor without a measured problem that this model cannot solve.
- `scripts/build-html.py` `PAGES` is the single source of page composition and order. A new fragment is added there and nowhere else.
- The root pages are generated artefacts. Never edit `index.html`, `admin.html`, `student.html` or `paper-preview.html` by hand; edit the fragment and rebuild.
- CSS indexes define cascade order. An index contains imports only. Adding a stylesheet means adding it to the correct index, in the position that matches intent.
- Script lists define load order. Adding a JS file means adding it to every page that needs it, before its dependents.
- The server is authoritative for attempts, deadlines, grading and audit. Browser copies are caches; never treat them as truth.

---

## 2. HTML standards

### Structure

- One `<!DOCTYPE html>`, `<html lang="en">`, `<meta charset>`, `<meta name="viewport">` per document, supplied by `html-src/*/document.html`.
- Exactly one `<main>` per page, one `<h1>`, and no skipped heading levels. Page titles are `<h1 class="page-title">`, not `div`s.
- Use `header`/`nav`/`main`/`aside`/`section`/`form`/`table`/`dialog` where the content is that thing. A `div` is for grouping with no semantics.
- No duplicate `id` values on a page. Verified: all four pages currently have zero.
- No inline `style` attributes. Verified: zero today.
- No inline `<script>` blocks. External deferred scripts only.

### Interaction

- Prefer a real `<button type="button">` over `div role="button" tabindex="0"`. If a synthetic button is unavoidable, handle Enter **and** Space.
- Native `<dialog>` + `showModal()` for modal surfaces; label with `aria-labelledby`; return focus to the opener on close; Escape closes.
- Inline event-handler attributes (`onclick=`) are legacy. New controls should use `data-action` plus a delegated listener. Do not add a new `onclick` to a fragment.
- Images always carry `alt`. Decorative SVG carries `aria-hidden="true"`. Icon-only buttons carry `aria-label`.
- Live regions (`aria-live="polite"`) for counts, marks summaries and async status.

### Repeated markup

- Repeated chrome (sidebar, toast host, portal end) belongs in a shared fragment only when the content is genuinely identical. Admin and student sidebars differ and stay separate.
- Do not abstract a table row or card that differs by feature; template literals in the owning renderer are the established pattern.

---

## 3. CSS standards

### Ownership

| Kind | Location |
|---|---|
| Tokens, reset, base typography, focus base | `css/common/foundation/` |
| Reusable visual components | `css/common/components/` |
| Single-rule helpers | `css/common/utilities/` |
| One feature's presentation | `css/pages/<role>/<feature>.css` or its folder |
| Page index | `css/pages/<role>.css` |

- A renderer shared by both portals gets **one** stylesheet in `css/common/components/`. `question-content-table` is the current violation to fix.
- Page files may size or arrange a shared component; they must not redefine its base appearance. Prefer a modifier (`.btn-sm`, `.input-field-compact`) over a page-scoped override.
- Prefix or scope feature classes so they cannot collide across portals (`exam-`, `review-`, `question-`).

### Tokens

- Use `var(--token)` for colour, radius, shadow, spacing and typography. The tokens file defines 42 values; 2 are unused and should be removed.
- No new literal hex colour outside `tokens.css` and the branding default map. 159 literals exist today; do not add more.
- Dark mode is driven by `data-theme="dark"` on `<html>`. Write dark rules beside the light rule, using the same selector shape.

### Responsive

- Approved breakpoint scale: **480, 768, 1024, 1280** px. Seventeen values exist today; do not introduce an eighteenth. Migrate opportunistically, not in a mass rewrite.
- Mobile-first is not required; consistency with the surrounding file is.

### Motion

- Animate specific properties (`background-color`, `opacity`, `transform`), not `all`. Four `transition: all` remain.
- Honour `prefers-reduced-motion`; the reset in `tokens.css` already does at a global level.
- `!important` is reserved for resets and third-party overrides. Ten exist; four are the reduced-motion reset (legitimate).

### Cascade hygiene

- Before moving a rule between files, prove the computed result is unchanged (cascade snapshot or manual diff).
- Do not merge duplicate rules across `@media` boundaries without checking order.
- Class names must describe the component, not its location (`review-score-banner`, not `left-box-2`).

---

## 4. JavaScript standards

### Scope and load order

- Classic scripts, global scope. That is the current architecture; make the contract explicit rather than pretending it is modular.
- Page-local helpers carry a page prefix (`adminStatusBadge`, `studentQuestionContentTables`) unless they are promoted to `js/shared/`.
- Only five `window.*` objects exist (`BrightAPI`, `Branding`, `BRIGHT_CONFIG`, `handleContentTableEnter`, `reviewState`). New cross-script surfaces should follow that pattern rather than inventing more free globals.
- A shared module lives in `js/shared/` and must not reference page modules. The exam runner reaches portal behaviour through a host interface (Phase D2), not through bare globals.
- Never declare the same function name in two files with different bodies. If two portals genuinely differ, prefix or consolidate.

### Functions and data

- One responsibility per function. Rendering functions may be long when they are a single template; they must not also mutate state or perform network calls.
- Keep values in the form the API returns them; do not add conversion layers for their own sake.
- No new abstraction, wrapper, option or configuration nobody asked for. Deletion beats addition.
- Remove unreachable branches and ignored parameters when found; do not leave "just in case" code.
- Sequential `await`s are correct when the second depends on the first. Independent reads may run concurrently only when failure handling stays clear.

### DOM

- Never build user-controlled HTML by string concatenation without `escapeHTML`/`escapeAttr`.
- Identifiers interpolated into attributes or inline handler strings must be escaped too. Prefer `data-*` attributes plus delegation over embedding arguments in handler source.
- Prefer `textContent` for plain text. `innerHTML` is acceptable for generated lists when every interpolation is escaped.
- Cache repeated `getElementById` lookups within a render pass when the node is used more than twice.
- Remove listeners you add on long-lived objects; clear intervals/timeouts on logout, submit failure and page teardown.

### State

- One source of truth per concern. The server is authoritative for attempts, answers, deadlines and grades; the browser cache is a projection.
- Do not store tokens in `localStorage`/`sessionStorage`; auth is HttpOnly cookies.
- Theme preference is the only user preference that belongs in `localStorage`, keyed per portal.
- Visibility and state classes (`is-hidden`, `active`, `warning`, `danger`) are preferred over writing `style.display` from JS.

### Errors and async

- Every network call is awaited or has an explicit `catch`. Failures surface to the user via `showToast` and never leave a button permanently disabled.
- A save is only successful when the server acknowledges it (`ok`/`savedAt`). Do not optimistically mark saved.
- Form submissions and exam actions are guarded against double submission (`submitBusy`, `runAdminActionOnce`).
- Do not log credentials, tokens, answers or personal data to the console. Remove diagnostic `console.warn`/`console.error` from production paths or gate them.

### Security

- Frontend validation is UX, not security. Never remove a server-side check because the UI already validates.
- CSRF tokens are attached by `js/api/http.js`; do not bypass it with raw `fetch` for mutations.
- External URLs are validated before being placed in `href`/`src` (the branding footer link already does this).
- `innerHTML` with server data is a sink: escape, or build with DOM APIs.

---

## 5. Accessibility baseline (WCAG 2.2 AA targets)

Every interactive change must satisfy:

1. **Keyboard**: all controls reachable and operable by keyboard; Space and Enter both work on buttons; no keyboard trap except inside a modal, where Escape exits.
2. **Focus**: visible `:focus-visible` indicator on every interactive element, in both themes, using `--focus-ring`.
3. **Names**: every control has an accessible name (visible label, `aria-label`, or `aria-labelledby`). Icon-only controls are labelled.
4. **Dialogs**: `role="dialog"`/native `<dialog>`, `aria-modal`, labelled by their heading, focus moved in, focus returned on close.
5. **Status**: asynchronous results announced through `aria-live="polite"`; errors are not colour-only.
6. **Structure**: one `h1`, ordered headings, landmark regions, real lists and tables with header cells.
7. **Contrast**: text meets 4.5:1 (normal) / 3:1 (large); check token pairs, not just literals. `#9ca3af` on `#f9fafb` (2.43:1) fails and must not be used for text.
8. **Motion**: respect `prefers-reduced-motion`; no essential information conveyed only by animation.
9. **Targets**: touch targets at least 24×24 CSS px, preferably 44×44 for primary actions.

Automated checks (axe) are a floor, not proof. Keyboard and screen-reader passes are required for modal, nav and exam-answer changes.

---

## 6. Build, cache and asset rules

- After any HTML fragment or CSS change: `python3 scripts/build-html.py`, then `--check`.
- CSS cache keys are content hashes generated by the build; never hand-edit a `?v=` on a stylesheet.
- JS cache keys are manual `YYYYMMDD-slug` values in `scripts.html`. Bump the file you changed; do not bump unrelated files.
- A new page requires edits in `scripts/build-html.py` (`PAGES`) and `server.js` (`PAGES` set).
- Assets go at the root only if the host serves them (`logo.png`, `robots.txt`); everything else belongs in `css/` or `js/`.
- No new external origins without a security and privacy review; the only external resource today is Google Fonts.
- Do not commit `.env` files, database dumps, logs, symbol dumps or design scratch files.

---

## 7. Testing expectations

| Change | Required check |
|---|---|
| HTML fragment or CSS | `build-html.py --check`; visual check of the affected page |
| JS file | `cd backend && npm run lint`; load the owning page |
| API bridge / normaliser | `node --test test/portal-format.test.js test/attempt-normalizers.test.js` |
| Autosave/submit/timer | `test/autosave*.test.js`, `test/submission.test.js`; manual submit and failed-save recovery |
| Question authoring | `e2e/question-formats.spec.js`, `e2e/table-answer-types.spec.js` |
| Student exam flow | `e2e/student-exam.spec.js` |
| Static host | `test/static-server.test.js` |
| New non-trivial logic (branch, loop, parser, money/security) | One small test or assert-based self-check |

A check that cannot run is reported as not run. A failing check is never made green by weakening an assertion, skipping a test or adding a suppression.

---

## 8. Review checklist

Every frontend pull request answers these six questions:

1. **Foundation** — does this belong in a shared component/token, or is it genuinely page-specific? If shared, is it in `css/common` / `js/shared`?
2. **Placement** — is the file in the folder its owner implies? Was a fragment added to `PAGES`, a stylesheet to its index, a script to every script list that needs it?
3. **Duplication** — did I copy an existing helper instead of using or extending it? If I copied, why is consolidation wrong?
4. **Safety** — is every interpolation escaped? Is every new mutation going through `js/api/http.js`? Did I preserve the server checks?
5. **Accessibility** — keyboard path, focus indicator, accessible name, dialog/live-region semantics, reduced motion.
6. **Cache and checks** — did I rebuild, bump the right `?v=`, and run the checks the change requires?

---

## 9. Rules for AI coding agents

- Read `AGENTS.md`, this file and the owning fragment before editing. Do not edit generated root pages directly.
- Run the build and the lint before reporting; report actual output, including failures.
- Do not add dependencies, frameworks or build tooling. Do not rename or reorganise files as a side effect of a bug fix.
- Do not delete code classified "probably unused" without a rendered-page check; static search is not proof.
- Do not weaken authentication, authorization, CSRF, escaping or server-side validation to make a UI path simpler.
- Do not claim a visual or runtime result that was not observed. State what was checked and what was not.
- Keep diffs minimal and reversible; one concern per change set.

---

## 10. Definition of done

A frontend change is done when:

- the smallest complete implementation is in place, with no unrequested features;
- the owning fragment, index and script list are updated;
- `build-html.py --check` passes and `npm run lint` passes;
- escaped output, keyboard access and focus behaviour are intact;
- the affected page has been opened and the changed surface observed (or that limitation is stated);
- the cache key for changed assets is correct;
- no unrelated file, formatting or naming churn is included.

These standards describe a 7–8/10 target for the categories scored in the audit. They intentionally do not require TypeScript, a bundler, a framework or a test-coverage threshold; none is supported by the current evidence base.
