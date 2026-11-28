#!/usr/bin/env python3
"""Assemble the static site entry pages from feature-organized HTML fragments."""

import argparse
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "html-src"
PAGES = {
    "index.html": [
        "login/document.html",
        "login/brand-panel.html",
        "login/authentication.html",
        "login/verification-shell.html",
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
        "admin/modals/profile.html",
        "admin/modals/exam-editor.html",
        "admin/modals/access-groups.html",
        "admin/modals/question-editor.html",
        "admin/modals/review-settings.html",
        "admin/modals/users.html",
        "admin/modals/attempt-review.html",
        "admin/scripts.html",
    ],
    "student.html": [
        "student/document.html",
        "student/portal.html",
        "student/exam/runner.html",
        "student/exam/instructions.html",
        "student/exam/dialogs.html",
        "student/review.html",
        "student/scripts.html",
    ],
}


def assemble(parts):
    return "".join((SOURCES / part).read_text() for part in parts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if generated pages are stale")
    args = parser.parse_args()

    stale = []
    for output, parts in PAGES.items():
        rendered = assemble(parts)
        destination = ROOT / output
        if args.check:
            if not destination.exists() or destination.read_text() != rendered:
                stale.append(output)
            else:
                print(f"OK {output}")
        else:
            destination.write_text(rendered)
            print(f"Built {output}")

    if stale:
        print("Out of date: " + ", ".join(stale), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
