import { parseGitRemoteUrl } from "#/utils/parse-git-remote-url";
import { isProvider } from "#/types/settings";
import { randomUUID } from "#/utils/random-uuid";
import type {
  ProjectRepositorySelection,
  ToolRepositoryErrorCode,
  ToolRepositorySpec,
} from "#/types/tool-repositories";

export const MAX_TOOL_REPOSITORIES = 3;

export interface ParsedToolRepositoryInput {
  url: string;
  fullName: string;
  provider: ToolRepositorySpec["provider"];
  error?: Extract<ToolRepositoryErrorCode, "invalid_url" | "unsupported_host">;
}

/**
 * Normalize a full HTTPS or SSH clone URL. A plain `owner/repo` shorthand is
 * also accepted because users often copy it from a git remote.
 */
export function parseToolRepositoryInput(
  input: string,
): ParsedToolRepositoryInput | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const parsed = parseGitRemoteUrl(trimmed);
  if (parsed?.repository) {
    if (!parsed.provider) {
      return {
        url: trimmed,
        fullName: parsed.repository,
        provider: null,
        error: "unsupported_host",
      };
    }
    return {
      url: trimmed,
      fullName: parsed.repository,
      provider: parsed.provider,
    };
  }

  // owner/repo shorthand (not a URL): assume GitHub and build a clone URL.
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    return {
      url: `https://github.com/${trimmed}`,
      fullName: trimmed,
      provider: "github",
    };
  }

  return {
    url: trimmed,
    fullName: "",
    provider: null,
    error: "invalid_url",
  };
}

/** Stable, filesystem-safe directory name for a tool repository checkout. */
export function toolRepositorySlug(fullName: string, ref: string): string {
  const base =
    fullName
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "repository";
  const hash = hashString(`${fullName}@${ref || "default"}`);
  return `${base}-${hash}`;
}

/** FNV-1a, enough to keep two refs of the same repo apart. */
export function hashString(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Tool checkouts live outside the writable project workspace. `~` is resolved
 * by the runtime shell; the frontend only needs a stable, displayable path.
 */
export function toolRepositoryLocalPath(fullName: string, ref: string): string {
  return `~/.openhands/tool-repos/${toolRepositorySlug(fullName, ref)}`;
}

export function toolRepositoryIdentity(
  repository: Pick<ToolRepositorySpec, "provider" | "fullName">,
): string {
  return `${repository.provider ?? "unknown"}:${repository.fullName.toLowerCase()}`;
}

export function isDuplicateToolRepository(
  repositories: readonly ToolRepositorySpec[],
  candidate: Pick<ToolRepositorySpec, "provider" | "fullName">,
): boolean {
  const identity = toolRepositoryIdentity(candidate);
  return repositories.some(
    (repository) => toolRepositoryIdentity(repository) === identity,
  );
}

export function inferRefType(ref: string): ToolRepositorySpec["refType"] {
  if (/^[0-9a-f]{7,64}$/i.test(ref.trim())) return "commit";
  return "branch";
}

export function createToolRepositorySpec(
  input: string,
  ref = "",
  existing: readonly ToolRepositorySpec[] = [],
  id: string = randomUUID(),
): ToolRepositorySpec {
  const parsed = parseToolRepositoryInput(input);
  const fullName = parsed?.fullName ?? "";
  const normalizedRef = ref.trim();
  const spec: ToolRepositorySpec = {
    id,
    url: parsed?.url ?? input.trim(),
    fullName,
    provider: parsed?.provider ?? null,
    ref: normalizedRef,
    refType: inferRefType(normalizedRef),
    localPath: toolRepositoryLocalPath(fullName, normalizedRef),
    validation: "idle",
    setupStatus: "idle",
  };

  if (parsed?.error) {
    return {
      ...spec,
      validation: "error",
      validationError: parsed.error,
    };
  }
  if (
    fullName &&
    isDuplicateToolRepository(existing, {
      provider: spec.provider,
      fullName,
    })
  ) {
    return {
      ...spec,
      validation: "error",
      validationError: "duplicate",
    };
  }
  return spec;
}

export function buildToolRepositoriesSystemContext(
  project: ProjectRepositorySelection | null,
  tools: readonly ToolRepositorySpec[],
): string {
  if (!project && tools.length === 0) return "";
  const lines: string[] = [
    "## Repository context",
    "The following repository layout is authoritative for this conversation.",
  ];

  if (project) {
    lines.push(
      `- Project workspace (writable): ${project.fullName}${project.branch ? ` @ ${project.branch}` : ""}. This is the only repository you may edit, commit to, or push to.`,
    );
  }

  if (tools.length > 0) {
    lines.push(
      "",
      "### Tool repositories (read-only references)",
      "These repositories are sources of reusable code, not part of the project workspace. They are cloned outside the workspace with a shallow checkout and made read-only.",
    );
    tools.forEach((tool, index) => {
      const ref = tool.ref || "default branch";
      lines.push(
        `${index + 1}. ${tool.fullName} @ ${ref} (${tool.provider ?? "git"})`,
        `   - Clone URL: ${tool.url}`,
        `   - Expected local path: ${tool.localPath}`,
        `   - Index: ${tool.localPath}.index.json (files, modules, functions, dependencies, README excerpt, license). Read the index before opening individual files.`,
        `   - Read-only: never edit, commit, push, or run install scripts from this checkout.`,
      );
    });
    lines.push(
      "",
      "### Tool repository rules",
      "- The project workspace is the only writable repository.",
      "- Copy or adapt code from a tool repository into the project workspace, add the required dependencies, and preserve the source LICENSE and an attribution comment.",
      "- Before a large transfer, explain what you will copy and from where.",
      "- Do not run setup/install scripts from a tool repository automatically; ask the user first.",
      "- If a tool checkout or its index is missing, tell the user instead of cloning it yourself; only the tool-repository setup may create it.",
    );
  }

  return lines.join("\n");
}

export function summarizeToolRepositoryIndex(tool: ToolRepositorySpec): string {
  if (!tool.index) return "";
  const parts = [
    `${tool.fullName}${tool.ref ? ` @ ${tool.ref}` : ""}`,
    `files: ${tool.index.files.length}`,
    `modules: ${tool.index.modules.slice(0, 12).join(", ") || "none"}`,
    `dependencies: ${tool.index.dependencies.slice(0, 12).join(", ") || "none"}`,
  ];
  if (tool.index.usage) {
    parts.push(`usage: ${tool.index.usage.slice(0, 500)}`);
  }
  return parts.join("\n");
}

const PROVIDER_HOSTS: Record<string, string> = {
  github: "github.com",
  gitlab: "gitlab.com",
  bitbucket: "bitbucket.org",
  azure_devops: "dev.azure.com",
};

function repositoryUrl(
  provider: ToolRepositorySpec["provider"],
  fullName: string,
): string {
  const host = PROVIDER_HOSTS[provider ?? ""] ?? "github.com";
  if (provider === "azure_devops") {
    const [organization, project, ...repository] = fullName.split("/");
    if (organization && project && repository.length > 0) {
      return `https://${host}/${organization}/${project}/_git/${repository.join("/")}`;
    }
  }
  return `https://${host}/${fullName}`;
}

export const TOOL_REPOSITORY_TAG_KEYS = [
  "toolrepo0",
  "toolrepo1",
  "toolrepo2",
] as const;

/** Compact server tags: `provider:owner/repo@ref` (URL is reconstructable). */
export function buildToolRepositoryTags(
  repositories: readonly ToolRepositorySpec[],
): Record<string, string> {
  const tags: Record<string, string> = {};
  repositories.slice(0, MAX_TOOL_REPOSITORIES).forEach((repository, index) => {
    if (!repository.fullName) return;
    tags[TOOL_REPOSITORY_TAG_KEYS[index]] =
      `${repository.provider ?? "github"}:${repository.fullName}${repository.ref ? `@${repository.ref}` : ""}`;
  });
  return tags;
}

/** Parse the compact tags written by {@link buildToolRepositoryTags}. */
export function parseToolRepositoryTags(
  tags: Record<string, string> | null | undefined,
): ToolRepositorySpec[] {
  if (!tags) return [];
  const repositories: ToolRepositorySpec[] = [];
  TOOL_REPOSITORY_TAG_KEYS.forEach((key) => {
    const raw = tags[key]?.trim();
    if (!raw) return;
    const at = raw.lastIndexOf("@");
    const coordinate = at >= 0 ? raw.slice(0, at) : raw;
    const ref = at >= 0 ? raw.slice(at + 1) : "";
    const colon = coordinate.indexOf(":");
    if (colon <= 0) return;
    const candidate = coordinate.slice(0, colon);
    if (!isProvider(candidate)) return;
    const provider = candidate;
    const fullName = coordinate.slice(colon + 1);
    if (!fullName) return;
    const url = repositoryUrl(provider, fullName);
    repositories.push({
      id: `tag-${key}-${hashString(`${provider}:${fullName}@${ref}`)}`,
      url,
      fullName,
      provider,
      ref,
      refType: inferRefType(ref),
      localPath: toolRepositoryLocalPath(fullName, ref),
      validation: "ready",
      setupStatus: "idle",
    });
  });
  return repositories;
}
