# Baseline report — pre-refactoring state

Branch checkpoint: `backup/pre-frontend-refactor-20261207-2112` at `36a007566a58af3b61cedaffb9b2c32fcec90a96`. Refactoring branch: `refactor/frontend-quality-and-modularity`.

## Environment discovery

- Package manifests: `backend/package.json` (Fastify 5, Prisma 5), root has no package.json. Python 3 build in `scripts/`.
- Build: `python3 scripts/build-html.py [--check]`, 4 generated pages from 38 fragments.
- Tests: `npm run lint` (Node syntax, 122 files at baseline), `node --test` (10 files), Playwright e2e (9 specs), `python3 -m unittest test_build_html.py` (2 tests).
- Database: PostgreSQL 14 + Redis on 127.0.0.1:5432/6379 via `backend/.infra/db-runtime` (bundled, no Docker). Dev DB `bright_exam`, e2e DB `bright_exam_e2e`.
- Redis is skipped in local dev (in-memory fallback).
- Playwright browsers installed at `~/Library/Caches/ms-playwright` (Chromium).
- Static host: `server.js` (zero-dependency Node, gzip, allowlist + realpath).

## Commands executed and results

| Command | Working dir | Exit | Result |
|---|---|---:|---|
| `python3 scripts/build-html.py --check` | root | 0 | `OK index.html` ×4 |
| `cd scripts && python3 -m unittest test_build_html.py` | scripts | 0 | 2 tests OK |
| `cd backend && npm run lint` | backend | 0 | "JavaScript syntax check passed for 122 file(s)." |
| `cd backend && node --test` | backend | 0 | 85 pass, 0 fail, 0 skipped, 64.1 s |
| `cd backend && npx playwright test e2e/student-exam.spec.js` | backend | 0 | 1 passed |
| `cd backend && npx playwright test e2e/question-formats.spec.js e2e/table-answer-types.spec.js` | backend | 1 | 4 failed, 9 passed (pre-existing) |

## Pre-existing failures (not introduced)

`e2e/question-formats.spec.js:6`, `e2e/table-answer-types.spec.js:13,61,112` — all fail at the checkpoint commit `36a0075` with identical errors, before any refactoring change. They exercise the question editor content-table (the user's pending answer-option layout work). Reproduced on the refactor branch with identical output. These are **not** caused by this initiative and remain open.

## What was not verified

- Live login and full administrator workflows under a real session were not exercised manually; e2e covers auth/admin/exam flows for 9 specs.
- Accessibility (screen reader, keyboard, focus) — no axe/Lighthouse run; source-evidence only.
- Visual regression screenshots — not captured; CSS changes relied on build checks.
- Performance measurements (Lighthouse, main-thread, memory) — none.
- Cross-browser (only Chromium).
- The 7 database-dependent `node:test` files run (they passed in the 85-test run).

## Limitations carried forward

- `backend/.env` has unquoted values on two lines; sourcing it prints harmless parse errors but `DATABASE_URL` is still applied. No change made.
- `.env.save` and `server.log` are gitignored and were not committed.