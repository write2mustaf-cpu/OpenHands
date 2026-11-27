"""Read-only project analysis used by the Agent Canvas Python service."""

from __future__ import annotations

import ast
import json
import os
import platform
import re
import subprocess
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from .security import (
    MAX_FILE_BYTES,
    is_binary,
    is_sensitive_file,
    should_skip_directory,
)

LANGUAGE_BY_SUFFIX = {
    ".bash": "Shell",
    ".c": "C",
    ".cc": "C++",
    ".cpp": "C++",
    ".cs": "C#",
    ".css": "CSS",
    ".dart": "Dart",
    ".go": "Go",
    ".h": "C/C++ header",
    ".hpp": "C++ header",
    ".html": "HTML",
    ".java": "Java",
    ".js": "JavaScript",
    ".json": "JSON",
    ".jsx": "JavaScript",
    ".kt": "Kotlin",
    ".kts": "Kotlin",
    ".lua": "Lua",
    ".md": "Markdown",
    ".php": "PHP",
    ".py": "Python",
    ".rb": "Ruby",
    ".rs": "Rust",
    ".scss": "SCSS",
    ".sh": "Shell",
    ".sql": "SQL",
    ".svelte": "Svelte",
    ".swift": "Swift",
    ".toml": "TOML",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".vue": "Vue",
    ".xml": "XML",
    ".yaml": "YAML",
    ".yml": "YAML",
}

MANIFEST_NAMES = {
    "Cargo.toml",
    "Gemfile",
    "build.gradle",
    "build.gradle.kts",
    "composer.json",
    "go.mod",
    "package.json",
    "pnpm-workspace.yaml",
    "poetry.lock",
    "pom.xml",
    "pyproject.toml",
    "requirements.txt",
    "settings.gradle",
    "settings.gradle.kts",
    "uv.lock",
}

ENTRYPOINT_NAMES = {
    "Dockerfile",
    "docker-compose.yml",
    "index.html",
    "main.py",
    "manage.py",
    "app.py",
    "server.py",
}


def _relative(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


def _iter_project_files(root: Path, max_files: int):
    seen = 0
    for current, directories, files in os.walk(root, topdown=True, followlinks=False):
        current_path = Path(current)
        directories[:] = sorted(
            name
            for name in directories
            if not should_skip_directory(name)
            and not (current_path / name).is_symlink()
        )
        for name in sorted(files):
            path = current_path / name
            if path.is_symlink() or is_sensitive_file(path):
                continue
            try:
                stat = path.stat()
            except OSError:
                continue
            if not path.is_file():
                continue
            yield path, stat.st_size
            seen += 1
            if seen >= max_files:
                return


def git_status(root: Path) -> dict:
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GIT_OPTIONAL_LOCKS"] = "0"
    try:
        result = subprocess.run(
            ["git", "-C", str(root), "status", "--porcelain=v1", "-b"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
            env=env,
        )
    except (OSError, subprocess.TimeoutExpired):
        return {"is_repo": False, "branch": None, "dirty": False, "files": []}

    if result.returncode != 0:
        return {"is_repo": False, "branch": None, "dirty": False, "files": []}

    lines = result.stdout.splitlines()
    header = lines[0] if lines and lines[0].startswith("## ") else ""
    branch = header[3:].split("...")[0].strip() if header else None
    ahead = 0
    behind = 0
    tracking = re.search(r"\[([^\]]+)\]", header)
    if tracking:
        ahead_match = re.search(r"ahead (\d+)", tracking.group(1))
        behind_match = re.search(r"behind (\d+)", tracking.group(1))
        ahead = int(ahead_match.group(1)) if ahead_match else 0
        behind = int(behind_match.group(1)) if behind_match else 0

    files = []
    for line in lines[1:]:
        if len(line) < 4:
            continue
        files.append({"status": line[:2].strip(), "path": line[3:]})
        if len(files) >= 200:
            break
    return {
        "is_repo": True,
        "branch": branch,
        "ahead": ahead,
        "behind": behind,
        "dirty": bool(files),
        "files": files,
    }


def _stack(root: Path) -> list[str]:
    stack = []
    package_json = root / "package.json"
    if package_json.exists():
        try:
            package = json.loads(package_json.read_text(encoding="utf-8"))
            dependencies = {
                **package.get("dependencies", {}),
                **package.get("devDependencies", {}),
            }
            for dependency, label in (
                ("react", "React"),
                ("next", "Next.js"),
                ("@capacitor/core", "Capacitor"),
                ("electron", "Electron"),
                ("vite", "Vite"),
                ("express", "Express"),
                ("typescript", "TypeScript"),
            ):
                if dependency in dependencies:
                    stack.append(label)
        except (OSError, json.JSONDecodeError):
            pass
    if (root / "pyproject.toml").exists() or (root / "requirements.txt").exists():
        stack.append("Python")
    if (root / "go.mod").exists():
        stack.append("Go")
    if (root / "Cargo.toml").exists():
        stack.append("Rust")
    if (root / "build.gradle").exists() or (root / "build.gradle.kts").exists():
        stack.append("Gradle")
    return list(dict.fromkeys(stack))


def extract_symbols(
    root: Path,
    *,
    max_files: int = 5000,
    max_symbols: int = 500,
) -> dict:
    """Extract top-level functions and classes without executing project code."""
    symbols: list[dict] = []
    scanned = 0
    truncated = False
    js_pattern = re.compile(
        r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?"
        r"(function|class|interface|type|enum|const|let|var)\s+"
        r"([A-Za-z_$][\w$]*)"
    )
    kotlin_pattern = re.compile(
        r"^\s*(?:(?:public|private|protected|internal|open|abstract|sealed|data|enum|annotation)\s+)*"
        r"(class|interface|object|fun|val|var)\s+([A-Za-z_][\w]*)"
    )

    for path, size in _iter_project_files(root, max_files):
        suffix = path.suffix.lower()
        if suffix not in {".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".kt", ".kts"}:
            continue
        if size > MAX_FILE_BYTES:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        scanned += 1
        relative = _relative(path, root)
        if suffix == ".py":
            try:
                module = ast.parse(text)
            except SyntaxError:
                continue
            for node in ast.walk(module):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    symbols.append(
                        {
                            "path": relative,
                            "kind": "class" if isinstance(node, ast.ClassDef) else "function",
                            "name": node.name,
                            "line": node.lineno,
                        }
                    )
        else:
            pattern = kotlin_pattern if suffix in {".kt", ".kts"} else js_pattern
            for line_number, line in enumerate(text.splitlines(), 1):
                match = pattern.match(line)
                if match:
                    kind, name = match.group(1), match.group(2)
                    symbols.append(
                        {
                            "path": relative,
                            "kind": "class" if kind in {"class", "interface", "object"} else "function",
                            "name": name,
                            "line": line_number,
                        }
                    )
        if len(symbols) >= max_symbols:
            truncated = True
            break

    symbols.sort(key=lambda item: (item["path"], item["line"]))
    return {
        "total": len(symbols),
        "scanned_files": scanned,
        "truncated": truncated,
        "items": symbols[:max_symbols],
    }


def analyze_project(root: Path, max_files: int = 5000) -> dict:
    max_files = max(1, min(int(max_files), 20000))
    languages: Counter[str] = Counter()
    language_bytes: Counter[str] = Counter()
    manifests: list[str] = []
    entrypoints: list[str] = []
    top_level: Counter[str] = Counter()
    total_bytes = 0
    file_count = 0
    truncated = False
    has_tests = False

    for path, size in _iter_project_files(root, max_files):
        file_count += 1
        total_bytes += size
        relative = _relative(path, root)
        if "test" in relative.lower():
            has_tests = True
        if len(relative.split("/")) > 1:
            top_level[relative.split("/")[0]] += 1
        language = LANGUAGE_BY_SUFFIX.get(path.suffix.lower())
        if language:
            languages[language] += 1
            language_bytes[language] += size
        if path.name in MANIFEST_NAMES:
            manifests.append(relative)
        if path.name in ENTRYPOINT_NAMES:
            entrypoints.append(relative)
    if file_count >= max_files:
        truncated = True

    return {
        "root": str(root),
        "name": root.name,
        "generated_at": datetime.now(UTC).isoformat(),
        "file_count": file_count,
        "total_bytes": total_bytes,
        "truncated": truncated,
        "languages": [
            {"name": name, "files": count, "bytes": language_bytes[name]}
            for name, count in languages.most_common(20)
        ],
        "manifests": sorted(manifests)[:50],
        "entrypoints": sorted(entrypoints)[:50],
        "top_level": [
            {"name": name, "files": count}
            for name, count in top_level.most_common(30)
        ],
        "stack": _stack(root),
        "git": git_status(root),
        "symbols": extract_symbols(root, max_files=min(max_files, 2000), max_symbols=300),
        "has_tests": has_tests,
        "has_ci": (root / ".github" / "workflows").is_dir(),
    }


def search_project(
    root: Path,
    query: str,
    *,
    max_results: int = 100,
    max_files: int = 5000,
    case_sensitive: bool = False,
) -> dict:
    query = query.strip()
    if not query:
        raise ValueError("Search query is required")
    if len(query) > 200:
        raise ValueError("Search query is too long")
    max_results = max(1, min(int(max_results), 500))
    max_files = max(1, min(int(max_files), 20000))
    needle = query if case_sensitive else query.casefold()
    matches = []
    scanned = 0
    truncated = False

    for path, size in _iter_project_files(root, max_files):
        scanned += 1
        if size > MAX_FILE_BYTES:
            continue
        try:
            data = path.read_bytes()
        except OSError:
            continue
        if is_binary(data):
            continue
        text = data.decode("utf-8", errors="ignore")
        haystack = text if case_sensitive else text.casefold()
        start = 0
        while True:
            index = haystack.find(needle, start)
            if index < 0:
                break
            line_number = text.count("\n", 0, index) + 1
            line_start = text.rfind("\n", 0, index) + 1
            line_end = text.find("\n", index)
            if line_end < 0:
                line_end = len(text)
            matches.append(
                {
                    "path": _relative(path, root),
                    "line": line_number,
                    "text": text[line_start:line_end][:400],
                }
            )
            if len(matches) >= max_results:
                truncated = True
                break
            start = index + max(1, len(needle))
        if truncated:
            break

    return {
        "query": query,
        "matches": matches,
        "scanned_files": scanned,
        "truncated": truncated,
    }


def tree(root: Path, max_depth: int = 3, max_entries: int = 500) -> dict:
    max_depth = max(0, min(int(max_depth), 8))
    max_entries = max(1, min(int(max_entries), 2000))
    counter = {"entries": 0, "truncated": False}

    def visit(path: Path, depth: int) -> dict:
        node = {"name": path.name, "path": _relative(path, root), "type": "directory"}
        children = []
        try:
            entries = sorted(path.iterdir(), key=lambda item: (not item.is_dir(), item.name.lower()))
        except OSError:
            entries = []
        for entry in entries:
            if counter["entries"] >= max_entries:
                counter["truncated"] = True
                break
            if entry.is_symlink():
                continue
            if entry.is_dir():
                if should_skip_directory(entry.name):
                    continue
                if depth >= max_depth:
                    continue
                children.append(visit(entry, depth + 1))
            elif entry.is_file() and not is_sensitive_file(entry):
                counter["entries"] += 1
                children.append(
                    {
                        "name": entry.name,
                        "path": _relative(entry, root),
                        "type": "file",
                    }
                )
        node["children"] = children
        return node

    return {
        "root": str(root),
        "tree": visit(root, 0),
        "truncated": counter["truncated"],
    }


def system_info(roots: tuple[Path, ...]) -> dict:
    return {
        "service": "agent-canvas-python",
        "version": "1.0.0",
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "machine": platform.machine(),
        "cwd": str(Path.cwd()),
        "roots": [str(root) for root in roots],
    }
