# Refactoring progress

## Batch B1 — Consolidate notification helpers (CQ-005 toast part)

- **Module:** `js/shared/ui.js` (new), `js/admin/ui.js`, `js/student/ui.js`, `js/login/ui.js`, script lists, generated pages.
- **Problem:** `showToast` implemented three times; login copy alone created the missing host and used 3500 ms; the other two threw when no host existed.
- **Solution:** one shared body (`showPortalToast`) plus one-line per-page wrappers preserving 4000/4000/3500 ms.
- **Files changed:** 11 (see commit).
- **Before/after:** toast bodies 3 → 1; total bytes 1052 → 1052 + 917 shared (script count +1 per page). Durations unchanged.
- **Tests:** 3 new node tests (host creation, host reuse/default type, per-page delay). Full suite 85 → 88 pass.
- **Gates:** source PASS, functional PASS, integration PASS, visual NOT VERIFIED, security PASS, efficiency PASS (duplication reduced), scope PASS.
- **Commit:** `ab23680`.

## Batch B2 — Preview toast availability (CQ-004)

- **Module:** `html-src/student/exam/preview.html`, `paper-preview.html`.
- **Problem:** preview loaded runner/submission which call `showToast`, but no file declared it → ReferenceError on any toast path.
- **Solution:** load shared toast + student wrapper on the preview page.
- **Commit:** `3cdcfed`.
- **Verification:** build --check OK; no e2e covers preview (gap recorded).

## Batch B3 — CI runs existing checks (CQ-016)

- **Module:** `.github/workflows/backend-checks.yml`.
- **Problem:** only 6 hand-picked `node --check` calls; lint, unit tests, build check, build tests never ran.
- **Solution:** backend job uses `npm run lint` + named database-free tests; new `frontend` job runs `build-html.py --check` and the Python build tests.
- **Commit:** `6f61275`.
- **Verification:** YAML parses (ruby), all referenced commands pass locally.

## Deferred batches

- B4 modal/dialog conversion (CQ-002) — requires approval.
- B5 CSP enforcement (CQ-001) — requires approval + compatibility review.
- B6 preview host contract (CQ-006) — blocked on green regression suite.
- B7 dead code (CQ-008) — blocked on green regression suite.
- B8 CSS consolidation (CQ-010, CQ-018) — visual verification unavailable.
- B9 theme engine consolidation (CQ-005 remainder) — not started.
- B10 `escapeHTML` consolidation (CQ-005 remainder) — needs contract comparison.