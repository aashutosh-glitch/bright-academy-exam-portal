# Findings tracker

Revalidation performed against the current tree on 2026-12-07/08. Audit is evidence, not specification; each finding re-checked for continued relevance, evidence accuracy and risk.

| ID | Original severity | Revalidated status | Module | Action taken | Commit | Verification | Final status |
|---|---|---|---|---|---|---|---|
| CQ-001 | High | Confirmed | HTML/security | Not implemented: requires staged event delegation and a separate CSP-enforcement approval. | — | Not run | Deferred — requires approval |
| CQ-002 | High | Confirmed | Accessibility | Not implemented: modal conversion changes keyboard/focus behaviour (accessibility improvement, not cleanup). | — | Not run | Deferred — requires approval |
| CQ-003 | Medium | Confirmed | HTML | Not implemented in this phase; mechanical `div`→`h1` swap, no behaviour change. | — | Not run | Deferred — low risk, next batch |
| CQ-004 | High | Confirmed | Reliability | Implemented: shared lazy host + preview now loads it. | `3cdcfed` | node test + build --check | Resolved and verified |
| CQ-005 | Medium | Confirmed (toast) | Duplication | Implemented for toast: one body, three one-line wrappers. Theme engine and `escapeHTML` still open. | `ab23680` | 3 new node tests, 88/88 pass | Improved and verified (partial) |
| CQ-006 | High | Confirmed | Architecture | Not implemented: regression suite not green (4 pre-existing failures) and no preview spec. | — | Not run | Deferred — high risk |
| CQ-007 | Medium | Confirmed | State | Not implemented: needs a designed shared-data contract. | — | Not run | Deferred |
| CQ-008 | Medium | Confirmed | Dead code | Not implemented: branch is in exam-critical `submission.js`; removal not verified. | — | Not run | Deferred — high risk |
| CQ-009 | Medium | Confirmed | Security | Not implemented: depends on CQ-001 delegation. | — | Not run | Deferred |
| CQ-010 | Medium | Confirmed | CSS | Not implemented: visual parity cannot be verified in this environment. | — | Not run | Deferred |
| CQ-011 | Medium | Confirmed | CSS | Not implemented. | — | Not run | Deferred |
| CQ-012 | Medium | Confirmed | CSS | Not implemented. | — | Not run | Deferred |
| CQ-013 | Medium | Confirmed | Performance | Not implemented: bundling is a build change, out of scope. | — | Not run | Deferred |
| CQ-014 | Medium | Confirmed | Maintainability | Not implemented. | — | Not run | Deferred |
| CQ-015 | Medium | Confirmed | Duplication | Not implemented: renames need consumer tracing; partial (showToast done). | — | Not run | Deferred |
| CQ-016 | Medium | Confirmed | Reliability | Implemented: workflow now runs lint, unit tests, build check, build tests. | `6f61275` | YAML parses; steps verified locally | Resolved and verified |
| CQ-017 | Low | Confirmed | Organization | Not implemented: `logo 2.png` is referenced by `server.js` tests; symbol dumps are low-value. | — | Not run | Deferred — low value |
| CQ-018 | Low | Confirmed | CSS | Not implemented: `transition: all` edits need hover-state visual checks. | — | Not run | Deferred |
| CQ-019 | Medium | Confirmed | Accessibility | Not implemented: accessibility behaviour change, needs approval. | — | Not run | Deferred — requires approval |
| CQ-020 | Low | Confirmed | Consistency | Not implemented. | — | Not run | Deferred |

## Disposition summary

- Resolved and verified: 2 (CQ-004, CQ-016)
- Improved and verified (partial): 1 (CQ-005 — toast only)
- Deferred: 17 (of which 4 require explicit behavioural-change approval: CQ-001, CQ-002, CQ-006, CQ-019; 2 are high-risk exam paths: CQ-006, CQ-008)

No finding was reclassified as a false positive. All 20 remain relevant.