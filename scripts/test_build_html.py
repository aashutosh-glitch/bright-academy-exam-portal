"""Regression tests for stylesheet discovery in the static HTML build."""

from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch


stylesheet_links = runpy.run_path(str(Path(__file__).with_name("build-html.py")))["stylesheet_links"]


class StylesheetLinksTest(unittest.TestCase):
    def test_nested_indexes_preserve_order_and_only_changed_files_get_new_versions(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "index.css").write_text('@import url("nested.css?v=old");\n@import url("last.css");')
            (root / "nested.css").write_text('/* shared */\n@import url("first.css");')
            (root / "first.css").write_text('p { color: black; }')
            (root / "last.css").write_text('@import url("print.css") print;')
            with patch.dict(stylesheet_links.__globals__, ROOT=root):
                before = list(stylesheet_links(root / "index.css"))
                (root / "first.css").write_text('p { color: blue; }')
                after = list(stylesheet_links(root / "index.css"))
        self.assertEqual(len(before), 2)
        self.assertIn('href="first.css?v=', before[0])
        self.assertIn('href="last.css?v=', before[1])
        self.assertNotEqual(before[0], after[0])
        self.assertEqual(before[1], after[1])


if __name__ == "__main__":
    unittest.main()
