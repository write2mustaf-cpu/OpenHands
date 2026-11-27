import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from agent_canvas_service.analysis import analyze_project, search_project, tree


class ProjectAnalysisTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "demo"
        (self.root / "src").mkdir(parents=True)
        (self.root / "tests").mkdir()
        (self.root / "node_modules" / "pkg").mkdir(parents=True)
        (self.root / ".github" / "workflows").mkdir(parents=True)

        (self.root / "package.json").write_text(
            json.dumps(
                {
                    "name": "demo",
                    "dependencies": {"react": "^19.0.0"},
                    "devDependencies": {"typescript": "^5.0.0"},
                }
            ),
            encoding="utf-8",
        )
        (self.root / "src" / "main.py").write_text(
            "def greet():\n    return 'hello world'\n", encoding="utf-8"
        )
        (self.root / "src" / "util.ts").write_text(
            "export const hello = 'hello';\n", encoding="utf-8"
        )
        (self.root / "tests" / "test_main.py").write_text(
            "def test_greet():\n    assert True\n", encoding="utf-8"
        )
        (self.root / "README.md").write_text("# Demo\n", encoding="utf-8")
        (self.root / ".env").write_text("API_KEY=super-secret\n", encoding="utf-8")
        (self.root / "node_modules" / "pkg" / "index.js").write_text(
            "module.exports = 1;\n", encoding="utf-8"
        )
        (self.root / ".github" / "workflows" / "ci.yml").write_text(
            "name: ci\n", encoding="utf-8"
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_analyze_reports_languages_and_skips_ignored_paths(self):
        result = analyze_project(self.root, max_files=100)
        self.assertGreaterEqual(result["file_count"], 6)
        names = {item["name"] for item in result["languages"]}
        self.assertIn("Python", names)
        self.assertIn("TypeScript", names)
        self.assertIn("React", result["stack"])
        self.assertIn("TypeScript", result["stack"])
        self.assertIn("package.json", result["manifests"])
        self.assertGreaterEqual(result["symbols"]["total"], 1)
        self.assertIn(
            "greet",
            {item["name"] for item in result["symbols"]["items"]},
        )
        self.assertTrue(result["has_tests"])
        self.assertTrue(result["has_ci"])
        paths = {item["name"] for item in result["top_level"]}
        self.assertNotIn("node_modules", paths)

    def test_search_skips_secrets_and_ignored_directories(self):
        result = search_project(self.root, "hello", max_files=100)
        paths = {match["path"] for match in result["matches"]}
        self.assertIn("src/main.py", paths)
        self.assertIn("src/util.ts", paths)
        self.assertNotIn(".env", paths)
        self.assertNotIn("node_modules/pkg/index.js", paths)

    def test_tree_omits_secrets_and_dependencies(self):
        result = tree(self.root, max_depth=4)
        text = json.dumps(result)
        self.assertIn("src", text)
        self.assertNotIn("node_modules", text)
        self.assertNotIn(".env", text)

    def test_git_status_reports_branch_and_dirty_files(self):
        if not shutil.which("git"):
            self.skipTest("git is unavailable")
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True)
        subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=self.root, check=True)
        subprocess.run(["git", "config", "user.name", "Test"], cwd=self.root, check=True)
        subprocess.run(["git", "add", "."], cwd=self.root, check=True)
        subprocess.run(["git", "commit", "-qm", "initial"], cwd=self.root, check=True)
        (self.root / "README.md").write_text("# Changed\n", encoding="utf-8")

        result = analyze_project(self.root, max_files=100)["git"]
        self.assertTrue(result["is_repo"])
        self.assertTrue(result["dirty"])
        self.assertIn("README.md", {item["path"] for item in result["files"]})


if __name__ == "__main__":
    unittest.main()
