#!/usr/bin/env python3
"""Assemble the static site entry pages from feature-organized HTML fragments."""

import argparse
import hashlib
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "html-src"
PAGES = {
    "index.html": [
        "login/document.html",
        "login/brand-panel.html",
        "login/sign-in.html",
        "login/create-account.html",
        "login/scripts.html",
    ],
    "admin.html": [
        "admin/document.html",
        "admin/shell.html",
        "admin/pages/dashboard.html",
        "admin/pages/exams.html",
        "admin/pages/question-bank.html",
        "admin/pages/students.html",
        "admin/pages/proctoring.html",
        "admin/pages/grades.html",
        "admin/pages/audit.html",
        "admin/pages/branding.html",
        "shared/portal-end.html",
        "admin/modals/profile.html",
        "admin/modals/exam-editor.html",
        "admin/modals/access-groups.html",
        "admin/modals/question-editor.html",
        "admin/modals/review-settings.html",
        "admin/modals/users.html",
        "admin/modals/attempt-review.html",
        "admin/scripts.html",
    ],
    "examination-policy.html": [
        "policy/document.html",
        "policy/body.html",
    ],
    "paper-preview.html": [
        "student/document.html",
        "student/exam/preview-body.html",
        "student/exam/runner.html",
        "student/exam/runner-dialogs.html",
        "student/exam/preview.html",
    ],
    "student.html": [
        "student/document.html",
        "student/shell.html",
        "student/pages/dashboard.html",
        "student/pages/exams.html",
        "student/pages/results.html",
        "shared/portal-end.html",
        "student/exam/runner.html",
        "student/exam/runner-dialogs.html",
        "student/exam/instructions.html",
        "student/exam/dialogs.html",
        "student/profile.html",
        "student/review.html",
        "student/scripts.html",
    ],
}


STYLE_MARKER = re.compile(r"<!-- styles: ([\w./-]+\.css) -->")
LOCAL_IMPORT = re.compile(r'@import url\("([\w./-]+\.css)(?:\?[^"]*)?"\);')


def stylesheet_links(path, parents=()):
    if path in parents:
        raise ValueError(f"Circular stylesheet import: {path}")
    content = path.read_bytes()
    rules = re.sub(r"/\*.*?\*/", "", content.decode("utf-8"), flags=re.S)
    imports = LOCAL_IMPORT.findall(rules)
    # Only expand pure local indexes. Leave conditional imports and CSS rules to the browser.
    if imports and not LOCAL_IMPORT.sub("", rules).strip():
        for source in imports:
            yield from stylesheet_links((path.parent / source).resolve(), (*parents, path))
    else:
        version = hashlib.sha256(content).hexdigest()[:12]
        yield f'<link rel="stylesheet" href="{path.relative_to(ROOT).as_posix()}?v={version}">'


def assemble(parts):
    html = "".join((SOURCES / part).read_text() for part in parts)
    return STYLE_MARKER.sub(lambda match: "\n".join(stylesheet_links(ROOT / match[1])), html)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if generated pages are stale")
    args = parser.parse_args()

    stale = []
    for output, parts in PAGES.items():
        rendered = assemble(parts)
        destination = ROOT / output
        if destination.exists() and destination.read_bytes() == rendered.encode("utf-8"):
            print(f"OK {output}")
        elif args.check:
            stale.append(output)
        else:
            destination.write_text(rendered, encoding="utf-8")
            print(f"Built {output}")

    if stale:
        print("Out of date: " + ", ".join(stale), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
