export interface GithubSkillSource {
  owner: string;
  repo: string;
  ref: string | null;
  path: string | null;
  nativeSource: string;
  repoPath: string | null;
  rawUrl: string;
}

export interface GithubSkillCandidate {
  path: string;
  rawUrl: string;
}

const GITHUB_HOSTS = new Set([
  "github.com",
  "www.github.com",
  "raw.githubusercontent.com",
  "api.github.com",
]);

function cleanPath(value: string): string {
  return value.replace(/^\/+|\/+$/g, "");
}

function isMarkdownPath(value: string): boolean {
  return /(^|\/)SKILL\.md$/i.test(value) || /\.md$/i.test(value);
}

function rawUrlFor(
  owner: string,
  repo: string,
  ref: string,
  path: string,
): string {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${cleanPath(path)}`;
}

function skillFilePath(path: string | null): string {
  if (!path) return "SKILL.md";
  return isMarkdownPath(path) ? path : `${path}/SKILL.md`;
}

function repoPathFor(path: string | null): string | null {
  if (!path) return null;
  if (!isMarkdownPath(path)) return path;
  return path.split("/").slice(0, -1).join("/") || null;
}

/**
 * Parses the supported GitHub forms into a fetchable raw URL and the
 * `github:owner/repo` source the local agent-server's installer expects.
 * Only GitHub hosts are accepted so a pasted URL cannot turn the settings
 * screen into a request proxy for arbitrary internal endpoints.
 */
export function parseGithubSkillSource(
  input: string,
): GithubSkillSource | null {
  const value = input.trim();
  if (!value) return null;

  if (value.startsWith("github:")) {
    const rest = value.slice("github:".length).replace(/^\/+/, "");
    const [owner, repo, ...pathParts] = rest.split("/");
    if (!owner || !repo) return null;
    const path = cleanPath(pathParts.join("/")) || null;
    return {
      owner,
      repo,
      ref: null,
      path,
      nativeSource: `github:${owner}/${repo}`,
      repoPath: repoPathFor(path),
      rawUrl: rawUrlFor(owner, repo, "HEAD", skillFilePath(path)),
    };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    const shorthand = /^([\w.-]+)\/([\w.-]+)(?:\/(.+))?$/.exec(value);
    if (!shorthand) return null;
    return parseGithubSkillSource(`github:${value}`);
  }

  if (!GITHUB_HOSTS.has(url.hostname)) return null;

  if (url.hostname === "raw.githubusercontent.com") {
    const [owner, repo, ref, ...pathParts] = url.pathname
      .split("/")
      .filter(Boolean);
    if (!owner || !repo || !ref) return null;
    const path = cleanPath(pathParts.join("/"));
    if (!path) return null;
    return {
      owner,
      repo,
      ref,
      path,
      nativeSource: `github:${owner}/${repo}`,
      repoPath: repoPathFor(path),
      rawUrl: value,
    };
  }

  if (url.hostname === "api.github.com") {
    const match = /^\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)$/.exec(
      url.pathname,
    );
    if (!match) return null;
    const [, owner, repo, path] = match;
    const ref = url.searchParams.get("ref");
    const cleanFilePath = cleanPath(path);
    return {
      owner,
      repo,
      ref,
      path: cleanFilePath,
      nativeSource: `github:${owner}/${repo}`,
      repoPath: repoPathFor(cleanFilePath),
      rawUrl: rawUrlFor(
        owner,
        repo,
        ref?.trim() || "HEAD",
        skillFilePath(cleanFilePath),
      ),
    };
  }

  const parts = url.pathname.split("/").filter(Boolean);
  const [owner, repo, marker, ...rest] = parts;
  if (!owner || !repo) return null;

  if (marker === "blob" || marker === "tree" || marker === "raw") {
    const ref = rest[0];
    const path = cleanPath(rest.slice(1).join("/")) || null;
    if (!ref) return null;
    return {
      owner,
      repo,
      ref,
      path,
      nativeSource: `github:${owner}/${repo}`,
      repoPath: repoPathFor(path),
      rawUrl: rawUrlFor(owner, repo, ref, skillFilePath(path)),
    };
  }

  return {
    owner,
    repo,
    ref: null,
    path: null,
    nativeSource: `github:${owner}/${repo}`,
    repoPath: null,
    rawUrl: rawUrlFor(owner, repo, "HEAD", "SKILL.md"),
  };
}

async function fetchWithTimeout(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    return await fetch(url, {
      cache: "no-store",
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export function githubRawUrlFor(
  source: GithubSkillSource,
  ref: string | null = source.ref,
): string {
  return rawUrlFor(
    source.owner,
    source.repo,
    ref?.trim() || source.ref?.trim() || "HEAD",
    skillFilePath(source.path),
  );
}

export async function fetchGithubSkillCandidates(
  source: GithubSkillSource,
  ref: string | null = source.ref,
): Promise<GithubSkillCandidate[]> {
  const targetRef = ref?.trim() || source.ref?.trim() || "HEAD";
  const treeUrl = `https://api.github.com/repos/${source.owner}/${source.repo}/git/trees/${encodeURIComponent(targetRef)}?recursive=1`;
  const response = await fetchWithTimeout(treeUrl, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) return [];
  const data = (await response.json()) as {
    tree?: Array<{ path?: string; type?: string }>;
  };
  return (data.tree ?? [])
    .filter(
      (entry) =>
        entry.type === "blob" &&
        entry.path &&
        /(^|\/)SKILL\.md$/i.test(entry.path),
    )
    .map((entry) => ({
      path: entry.path!,
      rawUrl: rawUrlFor(source.owner, source.repo, targetRef, entry.path!),
    }))
    .slice(0, 30);
}

export async function fetchSkillMarkdown(url: string): Promise<string> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !GITHUB_HOSTS.has(parsed.hostname)) {
    throw new Error("UNSUPPORTED_HOST");
  }
  const response = await fetchWithTimeout(url, {
    headers: { Accept: "text/plain, application/vnd.github.raw" },
  });
  if (!response.ok) {
    throw new Error(`HTTP_${response.status}`);
  }
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > 200_000) {
    throw new Error("FILE_TOO_LARGE");
  }
  const text = await response.text();
  if (text.length > 200_000) {
    throw new Error("FILE_TOO_LARGE");
  }
  return text;
}
