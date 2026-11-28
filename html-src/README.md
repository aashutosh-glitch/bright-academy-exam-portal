# HTML source

The root `index.html`, `admin.html`, and `student.html` files are the static pages served by the site. Their source is split into feature-named fragments here.

Run `python3 scripts/build-html.py` after editing fragments. The script concatenates them in document order and updates the root pages. Run `python3 scripts/build-html.py --check` to confirm the root pages match their sources.

Fragments are concatenated as-is. Keep element IDs, inline handlers, attributes, and script order unchanged; the existing page JavaScript depends on them.
