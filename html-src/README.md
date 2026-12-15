# HTML source

The root `index.html`, `admin.html`, `student.html`, `examination-policy.html`, and `paper-preview.html` files are generated from the UTF-8 fragments here.

Run `python3 scripts/build-html.py` after editing fragments. The script concatenates them in document order and updates the root pages. Run `python3 scripts/build-html.py --check` to confirm the root pages match their sources.

Fragments are concatenated as-is. Keep element IDs, inline handlers, attributes, and script order unchanged; the existing page JavaScript depends on them.

## Where to edit

| Feature | Source |
| --- | --- |
| Login, registration and email verification | `login/sign-in.html`, `login/create-account.html` |
| Examination policy | `policy/document.html`, `policy/body.html` |
| Teacher navigation, pages and dialogs | `admin/shell.html`, `admin/pages/`, `admin/modals/` |
| Student navigation, dashboard, exam list and results | `student/shell.html`, `student/pages/` |
| Taking an exam | `student/exam/` |
| Teacher preview | `student/exam/preview-body.html`, shared runner and dialogs, then `student/exam/preview.html` |
| Student profile and paper review | `student/profile.html`, `student/review.html` |

Each portal shell opens the main content area. After the last page, `shared/portal-end.html` closes it before the dialogs. Each role's `scripts.html` keeps its script loading order.

Register new fragments in `PAGES` in `scripts/build-html.py`. Run `python3 scripts/test_build_html.py` to check fragment coverage and stylesheet expansion. A rebuild writes only pages whose contents have changed.
