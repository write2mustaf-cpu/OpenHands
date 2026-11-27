import tempfile
import unittest
from pathlib import Path

from agent_canvas_service.security import (
    WorkspaceError,
    is_sensitive_file,
    resolve_workspace,
    token_matches,
)


class WorkspaceBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "project"
        self.root.mkdir()
        self.outside = Path(self.temp.name) / "outside"
        self.outside.mkdir()

    def tearDown(self):
        self.temp.cleanup()

    def test_accepts_root_and_nested_path(self):
        nested = self.root / "src"
        nested.mkdir()
        self.assertEqual(resolve_workspace(str(nested), (self.root,)), nested.resolve())
        self.assertEqual(resolve_workspace(None, (self.root,)), self.root.resolve())

    def test_rejects_path_outside_roots(self):
        with self.assertRaises(WorkspaceError):
            resolve_workspace(str(self.outside), (self.root,))

    def test_rejects_symlink_escape(self):
        link = self.root / "escape"
        try:
            link.symlink_to(self.outside, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("symlinks are unavailable")
        with self.assertRaises(WorkspaceError):
            resolve_workspace(str(link), (self.root,))

    def test_sensitive_files_are_skipped(self):
        for name in (
            ".env",
            ".env.local",
            ".git-credentials",
            ".netrc",
            "release.jks",
            "id_rsa",
            "server.pem",
            "service-account.json",
        ):
            self.assertTrue(is_sensitive_file(Path(name)), name)
        self.assertFalse(is_sensitive_file(Path("README.md")))

    def test_token_compare(self):
        self.assertTrue(token_matches("", None))
        self.assertTrue(token_matches("abc", "abc"))
        self.assertFalse(token_matches("abc", "abd"))
        self.assertFalse(token_matches("abc", None))


if __name__ == "__main__":
    unittest.main()
