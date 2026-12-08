# Deferred changes

## Requiring explicit behavioural-change approval

- **CQ-001** (inline handlers → CSP): security hardening. Needs a staged `data-action` migration per page and a report-only CSP trial. Do not enable enforcement without compatibility review.
- **CQ-002** (div modals → `<dialog>`): changes focus trapping, Escape, backdrop and form submission. Classify as accessibility improvement, not cleanup.
- **CQ-019** (focus indicators, Space on `role="button"` divs): accessibility behaviour change.

## Blocked on a green regression suite

- **CQ-006** (preview host contract): exam-critical; the suite has 4 pre-existing failures and no preview spec. Implement only after the suite is green and a preview characterization spec exists.
- **CQ-008** (unreachable submit branch, `canOpenSubmittedReview`, `addAuditEntry`): exam-critical; same blocker.

## Visual parity not verifiable here

- **CQ-010** (duplicate `question-content-table` CSS), **CQ-011** (breakpoints), **CQ-012** (page files restyling shared components), **CQ-018** (`transition: all`, unused tokens/classes).

## Out of scope / low value this phase

- **CQ-003** (missing `h1`): mechanical, deferred to keep the diff focused.
- **CQ-007** (shared-data divergence): needs a designed contract.
- **CQ-009** (raw IDs in inline handlers): depends on CQ-001.
- **CQ-013** (bundling): build change, no demonstrated necessity.
- **CQ-014** (oversized modules): split only when a change justifies it.
- **CQ-015** (duplicate function names): `showToast` done; others need consumer tracing.
- **CQ-017** (root stray files): `logo 2.png` is referenced by tests.
- **CQ-020** (style.display vs is-hidden): cosmetic.

## Remainder of CQ-005

- Theme engine consolidation (`js/admin/theme.js` vs `js/student/core.js`) and `escapeHTML` in `js/branding.js`: not started. Both need contract comparison first (storage keys, default theme, escaping context).

## Required approvals before proceeding

1. Approval to enable or trial CSP (CQ-001).
2. Approval to change modal keyboard/focus behaviour (CQ-002, CQ-019).
3. A green e2e suite plus a preview characterization spec before CQ-006/CQ-008.
4. Visual baseline (screenshots) before any CSS consolidation.