/**
 * Runs inside the agent-server workspace. It walks both checkouts and returns
 * a dependency-aware feature map. Keeping this in one Python process avoids
 * one round-trip per file and works on the Linux and Windows runtimes that
 * ship with Agent Canvas.
 */
export const FUSION_ANALYZER_SCRIPT = String.raw`import json
import os
import re
import subprocess
import sys

EXCLUDED = {
    ".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build",
    ".next", ".cache", ".pytest_cache", ".mypy_cache", ".turbo",
    ".parcel-cache", "target", "coverage", "vendor", ".idea", ".vscode",
}
TEXT_EXTENSIONS = {
    ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs",
    ".java", ".kt", ".kts", ".cs", ".rb", ".php", ".swift", ".scala",
    ".css", ".scss", ".sass", ".less", ".html", ".vue", ".svelte",
    ".json", ".md", ".yml", ".yaml", ".toml", ".sql", ".sh",
}
LANGUAGE_NAMES = {
    ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript",
    ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
    ".py": "Python", ".go": "Go", ".rs": "Rust", ".java": "Java",
    ".kt": "Kotlin", ".kts": "Kotlin", ".cs": "C#", ".rb": "Ruby",
    ".php": "PHP", ".swift": "Swift", ".scala": "Scala",
    ".css": "CSS", ".scss": "SCSS", ".sass": "SCSS", ".less": "LESS",
    ".html": "HTML", ".vue": "Vue", ".svelte": "Svelte",
    ".json": "JSON", ".md": "Markdown", ".yml": "YAML",
    ".yaml": "YAML", ".toml": "TOML", ".sql": "SQL", ".sh": "Shell",
}
RESOLVE_EXTENSIONS = [
    "", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py",
    ".json", ".css", ".scss", ".md",
]
NESTED_CONTAINERS = {
    "features", "modules", "services", "engines", "packages", "apps",
    "domains", "screens", "pages", "routes",
}
SYMBOL_RE = re.compile(
    r"(?:export\s+(?:default\s+)?(?:async\s+)?(?:class|function|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*))"
    r"|(?:^|\n)\s*(?:async\s+)?def\s+([A-Za-z_]\w*)"
    r"|(?:^|\n)\s*class\s+([A-Za-z_]\w*)"
    r"|(?:^|\n)\s*(?:public\s+|protected\s+|private\s+)?(?:static\s+)?(?:final\s+)?(?:class|interface|enum|record)\s+([A-Za-z_]\w*)"
    r"|(?:^|\n)\s*(?:type|func)\s+([A-Za-z_]\w*)",
    re.MULTILINE,
)
IMPORT_RE = re.compile(
    r"""(?:from\s+|require\s*\(\s*|import\s+)['"]([^'"]+)['"]""",
    re.MULTILINE,
)
EXPORT_LIST_RE = re.compile(r"export\s*\{([^}]+)\}", re.MULTILINE)

def run_git(root, args):
    try:
        result = subprocess.run(
            ["git", "-C", root] + args,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=15,
            check=False,
        )
        return result.stdout.strip()
    except Exception:
        return ""

def read_text(path, limit=400_000):
    try:
        if os.path.getsize(path) > limit:
            return ""
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            return handle.read(limit)
    except Exception:
        return ""

def language_for(path):
    return LANGUAGE_NAMES.get(os.path.splitext(path)[1].lower(), "Other")

def walk_files(root):
    files = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(
            name for name in dirnames
            if name not in EXCLUDED and not name.startswith(".")
        )
        for filename in sorted(filenames):
            if filename.startswith("."):
                continue
            absolute = os.path.join(dirpath, filename)
            relative = os.path.relpath(absolute, root).replace(os.sep, "/")
            if len(files) >= 6000:
                return files
            files.append(relative)
    return files

def package_info(root):
    package_path = os.path.join(root, "package.json")
    if not os.path.isfile(package_path):
        return None, {}, {}
    try:
        with open(package_path, "r", encoding="utf-8") as handle:
            package = json.load(handle)
        return (
            str(package.get("name") or "") or None,
            {str(k): str(v) for k, v in (package.get("dependencies") or {}).items()},
            {str(k): str(v) for k, v in (package.get("devDependencies") or {}).items()},
        )
    except Exception:
        return None, {}, {}

def repo_summary(root):
    files = walk_files(root)
    languages = {}
    total_bytes = 0
    for relative in files:
        absolute = os.path.join(root, relative)
        try:
            total_bytes += os.path.getsize(absolute)
        except Exception:
            pass
        language = language_for(relative)
        languages[language] = languages.get(language, 0) + 1
    package_name, dependencies, dev_dependencies = package_info(root)
    return {
        "name": os.path.basename(os.path.abspath(root)),
        "branch": run_git(root, ["rev-parse", "--abbrev-ref", "HEAD"]),
        "commit": run_git(root, ["rev-parse", "--short", "HEAD"]),
        "fileCount": len(files),
        "totalBytes": total_bytes,
        "languages": languages,
        "packageName": package_name,
        "dependencies": dependencies,
        "devDependencies": dev_dependencies,
    }, files

def package_name_for_import(spec):
    if spec.startswith(".") or spec.startswith("/"):
        return None
    if spec.startswith("node:") or spec in {
        "fs", "path", "os", "crypto", "http", "https", "url", "util",
        "events", "stream", "buffer", "child_process", "assert", "zlib",
    }:
        return None
    if spec.startswith("@"):
        parts = spec.split("/")
        return "/".join(parts[:2]) if len(parts) > 1 else spec
    return spec.split("/")[0]

def resolve_import(root, current_file, spec):
    if not spec.startswith("."):
        return None
    base = os.path.normpath(os.path.join(os.path.dirname(current_file), spec))
    for suffix in RESOLVE_EXTENSIONS:
        candidate = base + suffix
        absolute = os.path.join(root, candidate)
        if os.path.isfile(absolute):
            return candidate.replace(os.sep, "/")
    for suffix in RESOLVE_EXTENSIONS[1:]:
        candidate = os.path.join(base, "index" + suffix)
        absolute = os.path.join(root, candidate)
        if os.path.isfile(absolute):
            return candidate.replace(os.sep, "/")
    return None

def feature_groups(root, files):
    groups = {}
    source_root = None
    for candidate in ("src", "app", "lib", "packages", "components", "services", "engines", "modules", "features"):
        if os.path.isdir(os.path.join(root, candidate)):
            source_root = candidate
            break
    if source_root == "packages":
        base = os.path.join(root, "packages")
        for entry in sorted(os.listdir(base)):
            full = os.path.join(base, entry)
            if os.path.isdir(full) and not entry.startswith("."):
                groups["packages/" + entry] = "directory"
        if groups:
            return groups
    if source_root:
        base = os.path.join(root, source_root)
        for entry in sorted(os.listdir(base)):
            if entry.startswith("."):
                continue
            full = os.path.join(base, entry)
            prefix = source_root + "/" + entry
            if entry in NESTED_CONTAINERS and os.path.isdir(full):
                nested_added = False
                for child in sorted(os.listdir(full)):
                    if child.startswith("."):
                        continue
                    child_full = os.path.join(full, child)
                    groups[prefix + "/" + child] = (
                        "directory" if os.path.isdir(child_full) else "file"
                    )
                    nested_added = True
                direct_files = [
                    name for name in sorted(os.listdir(full))
                    if not name.startswith(".")
                    and os.path.isfile(os.path.join(full, name))
                ]
                if direct_files:
                    groups[prefix + "/_root"] = "group"
                    nested_added = True
                if not nested_added:
                    groups[prefix] = "directory"
            else:
                groups[prefix] = "directory" if os.path.isdir(full) else "file"
        root_files = [
            relative for relative in files
            if "/" not in relative and relative.endswith((".ts", ".tsx", ".js", ".jsx", ".py"))
        ]
        if root_files:
            groups[source_root + "/_root"] = "group"
        if groups:
            return groups
    for relative in files:
        parts = relative.split("/")
        if len(parts) > 1:
            groups[parts[0]] = "directory"
    root_files = [relative for relative in files if "/" not in relative]
    if root_files:
        groups["_root"] = "group"
    return groups

def files_for_group(files, path):
    if path.endswith("/_root"):
        prefix = path[:-6].rstrip("/")
        return [
            f for f in files
            if f.startswith(prefix + "/") and "/" not in f[len(prefix) + 1:]
        ]
    if path == "_root":
        return [f for f in files if "/" not in f]
    return [f for f in files if f == path or f.startswith(path + "/")]

def extract_symbols(root, file, text):
    symbols = []
    for match in SYMBOL_RE.finditer(text):
        name = next((group for group in match.groups() if group), None)
        if name:
            symbols.append({"name": name, "kind": "symbol", "file": file})
    for match in EXPORT_LIST_RE.finditer(text):
        for part in match.group(1).split(","):
            name = part.strip().split(" as ")[-1].strip()
            if re.match(r"^[A-Za-z_$][\w$]*$", name):
                symbols.append({"name": name, "kind": "export", "file": file})
    unique = {}
    for symbol in symbols:
        unique[(symbol["name"], symbol["file"])] = symbol
    return list(unique.values())

def analyze_feature(root, files, path, kind, base_symbols, base_files, base_features, package_dependencies):
    selected = files_for_group(files, path)
    if not selected:
        return None
    symbols = []
    internal_imports = set()
    external = {}
    size = 0
    for relative in selected:
        absolute = os.path.join(root, relative)
        try:
            size += os.path.getsize(absolute)
        except Exception:
            pass
        text = read_text(absolute)
        symbols.extend(extract_symbols(root, relative, text))
        for match in IMPORT_RE.finditer(text):
            spec = match.group(1)
            package = package_name_for_import(spec)
            if package:
                external[package] = package_dependencies.get(package, "*")
            resolved = resolve_import(root, relative, spec)
            if resolved and not (resolved == path or resolved.startswith(path + "/")):
                internal_imports.add(resolved)
    # Follow internal imports so a selected feature carries the helpers it needs.
    extra = set()
    queue = list(internal_imports)
    seen = set(selected)
    while queue and len(extra) < 200:
        relative = queue.pop(0)
        if relative in seen:
            continue
        seen.add(relative)
        extra.add(relative)
        text = read_text(os.path.join(root, relative))
        for match in IMPORT_RE.finditer(text):
            resolved = resolve_import(root, relative, match.group(1))
            if resolved and resolved not in seen:
                queue.append(resolved)
    symbol_names = {symbol["name"] for symbol in symbols}
    conflict_files = [relative for relative in selected + sorted(extra) if relative in base_files]
    symbol_conflicts = sorted(symbol_names.intersection(base_symbols))
    languages = sorted({language_for(relative) for relative in selected})
    description = ""
    for readme in ("README.md", "readme.md", "README", "package.json"):
        candidate = os.path.join(root, path, readme) if kind == "directory" else ""
        if candidate and os.path.isfile(candidate):
            description = read_text(candidate, 1200).strip()[:360]
            break
    if not description:
        description = "%d files · %s" % (len(selected), ", ".join(languages) or "Other")
    return {
        "id": path.replace("/", "-"),
        "name": os.path.basename(path) or path,
        "path": path,
        "kind": kind,
        "description": description,
        "files": selected,
        "extraFiles": sorted(extra),
        "fileCount": len(selected),
        "sizeBytes": size,
        "languages": languages,
        "symbols": symbols[:300],
        "internalImports": sorted(internal_imports),
        "externalDependencies": external,
        "conflictFiles": conflict_files,
        "symbolConflicts": symbol_conflicts,
        "sharedWithBase": path in base_features,
    }

def main():
    base_root = os.path.abspath(sys.argv[1])
    source_root = os.path.abspath(sys.argv[2])
    base_summary, base_files = repo_summary(base_root)
    source_summary, source_files = repo_summary(source_root)
    base_set = set(base_files)
    base_groups = feature_groups(base_root, base_files)
    source_groups = feature_groups(source_root, source_files)
    base_symbols = set()
    for relative in base_files:
        if relative.endswith(tuple(TEXT_EXTENSIONS)):
            for symbol in extract_symbols(base_root, relative, read_text(os.path.join(base_root, relative), 120_000)):
                base_symbols.add(symbol["name"])
    source_dependencies = source_summary["dependencies"]
    features = []
    for path, kind in sorted(source_groups.items()):
        feature = analyze_feature(
            source_root, source_files, path, kind, base_symbols, base_set,
            base_groups, source_dependencies,
        )
        if feature:
            features.append(feature)
    dependency_conflicts = []
    for name, source_version in source_dependencies.items():
        base_version = base_summary["dependencies"].get(name)
        if base_version and base_version != source_version:
            dependency_conflicts.append({"name": name, "base": base_version, "source": source_version})
    all_conflicts = sorted({path for feature in features for path in feature["conflictFiles"]})
    all_symbol_conflicts = sorted({name for feature in features for name in feature["symbolConflicts"]})
    print(json.dumps({
        "base": base_summary,
        "source": source_summary,
        "features": features,
        "sharedFeatures": sorted(set(source_groups).intersection(base_groups)),
        "conflicts": {
            "files": all_conflicts,
            "symbols": all_symbol_conflicts,
            "dependencies": dependency_conflicts,
        },
    }, ensure_ascii=False))

if __name__ == "__main__":
    main()
`;
