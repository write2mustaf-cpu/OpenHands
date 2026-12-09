import type {
  ToolRepositoryIndex,
  ToolRepositorySpec,
} from "#/types/tool-repositories";

const INDEX_MARKER = "__TOOL_INDEX__";
const CLONE_MARKER = "__TOOL_CLONE_OK__";

export interface ToolRepositorySetupOutput {
  index: ToolRepositoryIndex | null;
  cloned: boolean;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function indexerScript(): string {
  return String.raw`
import json, os, re, sys
root = sys.argv[1]
skip_dirs = {".git", "node_modules", "dist", "build", "coverage", ".next", ".venv", "venv", "vendor", "target", "__pycache__"}
files = []
source_files = []
for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs and not d.startswith("."))
    for name in sorted(filenames):
        rel = os.path.relpath(os.path.join(dirpath, name), root)
        if rel.startswith(".git/") or rel.startswith("."):
            continue
        files.append(rel)
        if name.lower().endswith((".py", ".js", ".jsx", ".ts", ".tsx", ".go", ".rs", ".java", ".kt", ".rb", ".php", ".cs", ".swift", ".vue", ".svelte")):
            source_files.append(rel)
        if len(files) >= 400:
            break
    if len(files) >= 400:
        break

def read(rel, limit=8000):
    try:
        with open(os.path.join(root, rel), "r", encoding="utf-8", errors="replace") as handle:
            return handle.read(limit)
    except OSError:
        return ""

deps = set()
for manifest in ("package.json", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod", "pom.xml", "build.gradle", "composer.json"):
    text = read(manifest, 12000)
    if not text:
        continue
    try:
        if manifest.endswith(".json"):
            data = json.loads(text)
            for key in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
                deps.update((data.get(key) or {}).keys())
        else:
            for match in re.finditer(r'(?m)^\s*["\']?([A-Za-z0-9_.@/-]+)["\']?\s*(?:[=<>~^]|$)', text):
                name = match.group(1)
                if name and len(name) < 80 and not name.startswith("#"):
                    deps.add(name)
    except Exception:
        pass

readme = ""
for candidate in ("README.md", "README.rst", "README.txt", "README", "readme.md"):
    readme = read(candidate, 7000)
    if readme:
        break
license_text = ""
for candidate in ("LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"):
    license_text = read(candidate, 2500)
    if license_text:
        break

usage = ""
fenced = re.search(r"\x60\x60\x60[^\n]*\n(.*?)\x60\x60\x60", readme, re.S)
if fenced:
    usage = fenced.group(1).strip()[:1200]
elif readme:
    usage = " ".join(readme.split())[:1200]

functions = []
modules = []
for rel in source_files[:80]:
    text = read(rel, 20000)
    modules.append(rel)
    for match in re.finditer(r'(?m)^\s*(?:export\s+)?(?:async\s+)?(?:def|function|class|interface|type|const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)', text):
        name = match.group(1)
        if name not in functions:
            functions.append(name + " — " + rel)
        if len(functions) >= 120:
            break

tools = []
for rel in modules[:24]:
    tools.append({"name": os.path.basename(rel), "path": rel, "kind": "module"})
for item in functions[:24]:
    name, _, path = item.partition(" — ")
    tools.append({"name": name, "path": path, "kind": "function"})

payload = {
    "files": files[:300],
    "modules": modules[:120],
    "functions": functions[:120],
    "dependencies": sorted(deps)[:120],
    "readme": readme[:5000],
    "usage": usage,
    "license": license_text[:2000],
    "tools": tools[:40],
}
if len(sys.argv) > 2:
    with open(sys.argv[2], "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
print("__TOOL_INDEX__" + json.dumps(payload, ensure_ascii=False))
`;
}

/**
 * Deterministic, shallow, read-only checkout + index command. The command text
 * never contains a token: private clones read the provider token from the
 * runtime environment through a short-lived git credential helper.
 */
export function buildToolRepositorySetupScript(
  repository: ToolRepositorySpec,
): string {
  const dir = repository.localPath.startsWith("~/")
    ? `"$HOME/${repository.localPath.slice(2)}"`
    : shellQuote(repository.localPath);
  const url = shellQuote(repository.url);
  const ref = repository.ref.trim();
  const cloneArgs = [
    "--depth",
    "1",
    "--single-branch",
    ...(ref && repository.refType !== "commit" ? ["--branch", ref] : []),
  ];
  const cloneArgText = cloneArgs.map(shellQuote).join(" ");
  const commitFetch =
    ref && repository.refType === "commit"
      ? `git -C "$tmp" fetch --depth 1 origin ${shellQuote(ref)} && git -C "$tmp" checkout --detach FETCH_HEAD`
      : "";
  const checkout = ref && repository.refType === "commit" ? commitFetch : "";

  return `
set -eu
dir=${dir}
url=${url}
ref=${shellQuote(ref)}
root="$HOME/.openhands/tool-repos"
mkdir -p "$root"
if [ -d "$dir/.git" ]; then
  echo ${CLONE_MARKER}
else
  tmp="$dir.tmp.$$"
  trap 'rm -rf "$tmp"' EXIT
  rm -rf "$tmp"
  auth=""
  token="\${GITHUB_TOKEN:-\${GITLAB_TOKEN:-\${BITBUCKET_TOKEN:-\${AZURE_DEVOPS_TOKEN:-}}}}"
  case "$url" in
    git@*|ssh://*) ;;
    *) if [ -n "$token" ]; then
         export OH_TOOL_TOKEN="$token"
         auth='credential.helper=!f() { echo username=oauth2; echo password="$OH_TOOL_TOKEN"; }; f'
       fi ;;
  esac
  if [ -n "$auth" ]; then
    git -c "$auth" clone ${cloneArgText} -- "$url" "$tmp"
  else
    git clone ${cloneArgText} -- "$url" "$tmp"
  fi
  ${checkout}
  mkdir -p "$tmp/.git/hooks"
  for hook in pre-commit pre-push pre-receive update; do
    printf '#!/bin/sh\\necho "This tool repository is read-only." >&2\\nexit 1\\n' > "$tmp/.git/hooks/$hook"
    chmod +x "$tmp/.git/hooks/$hook"
  done
  git -C "$tmp" config core.hooksPath .git/hooks
  git -C "$tmp" config receive.denyCurrentBranch refuse
  git -C "$tmp" remote set-url --push origin "disabled://read-only"
  printf 'read-only tool repository\\n' > "$tmp/.openhands-read-only"
  rm -rf "$dir"
  mv "$tmp" "$dir"
  echo ${CLONE_MARKER}
fi
chmod -R a-w "$dir" 2>/dev/null || true
if command -v python3 >/dev/null 2>&1; then
  python3 - "$dir" "$dir.index.json" <<'PY'
${indexerScript()}
PY
else
  printf '%s' '${INDEX_MARKER}{"files":[],"modules":[],"functions":[],"dependencies":[],"readme":"","usage":"","license":"","tools":[]}' > "$dir.index.json"
  echo '${INDEX_MARKER}{"files":[],"modules":[],"functions":[],"dependencies":[],"readme":"","usage":"","license":"","tools":[]}'
fi
`;
}

export function parseToolRepositorySetupOutput(
  stdout: string,
): ToolRepositorySetupOutput {
  const cloned = stdout.includes(CLONE_MARKER);
  const line = stdout
    .split("\n")
    .find((entry) => entry.startsWith(INDEX_MARKER));
  if (!line) return { index: null, cloned };
  try {
    return {
      index: JSON.parse(line.slice(INDEX_MARKER.length)) as ToolRepositoryIndex,
      cloned,
    };
  } catch {
    return { index: null, cloned };
  }
}

/** Unlocks and deletes a tool checkout plus its index file. */
export function buildToolRepositoryRemoveScript(
  repository: ToolRepositorySpec,
): string {
  const dir = repository.localPath.startsWith("~/")
    ? `"$HOME/${repository.localPath.slice(2)}"`
    : shellQuote(repository.localPath);
  return `set -eu
dir=${dir}
chmod -R u+w "$dir" 2>/dev/null || true
rm -rf "$dir" "$dir.index.json"
`;
}
