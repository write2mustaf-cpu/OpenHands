import type { FusionAnalysis, FusionFeature } from "./repository-fusion-types";

const SAFE_URL_PROTOCOLS = new Set([
  "https:",
  "http:",
  "ssh:",
  "git:",
  "file:",
]);

/** Reject anything that could be interpreted as a git option or shell payload. */
export function validateRepositoryUrl(value: string): string | null {
  const url = value.trim();
  if (!url) return "Repository URL is required.";
  if (url.startsWith("-") || /[\0\r\n"]/.test(url)) {
    return "Repository URL contains invalid characters.";
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) return null;
  if (/^git@[^:\s]+:[^\s]+$/.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol)) {
      return "Only https, http, ssh, git, and file URLs are supported.";
    }
    return null;
  } catch {
    return "Enter a valid Git URL (https://..., git@..., or owner/repo).";
  }
}

export function shellQuote(value: string): string {
  return `"${value.replace(/["$`]/g, "\\$&")}"`;
}

export function validateBranchName(value: string): string | null {
  const branch = value.trim();
  if (!branch) return null;
  if (
    branch.startsWith("-") ||
    branch.includes("..") ||
    !/^[A-Za-z0-9._/-]+$/.test(branch)
  ) {
    return "Branch names may contain letters, numbers, dots, slashes, and dashes only.";
  }
  return null;
}

export function safeRelativePath(path: string): string | null {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "");
  if (!normalized || normalized.startsWith("/") || normalized.includes("\0")) {
    return null;
  }
  const segments = normalized.split("/");
  if (
    segments.some((segment) => !segment || segment === "." || segment === "..")
  ) {
    return null;
  }
  return normalized;
}

export function sanitizeCommandOutput(value: string): string {
  return value
    .replace(/(https?:\/\/)[^/@\s]+@/g, "$1<redacted>@")
    .replace(
      /([?&](?:token|access_token|auth|password)=)[^&\s]+/gi,
      "$1<redacted>",
    )
    .slice(0, 200_000);
}

export function parseFusionAnalysis(
  raw: string,
  context: {
    session: string;
    workingDir: string;
    baseDir: string;
    sourceDir: string;
  },
): FusionAnalysis {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("The repository analyzer returned an invalid response.");
  }
  const record = parsed as Record<string, unknown>;
  const base = record.base as Record<string, unknown> | undefined;
  const source = record.source as Record<string, unknown> | undefined;
  if (!base || !source || !Array.isArray(record.features)) {
    throw new Error("The repository analyzer response is incomplete.");
  }

  const features = (record.features as unknown[])
    .slice(0, 2_000)
    .map((item) => normalizeFeature(item))
    .filter((item): item is FusionFeature => item !== null);

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    session: context.session,
    workingDir: context.workingDir,
    baseDir: context.baseDir,
    sourceDir: context.sourceDir,
    base: normalizeRepo(base),
    source: normalizeRepo(source),
    features,
    sharedFeatures: toStringArray(record.sharedFeatures).filter((file) =>
      safeRelativePath(file),
    ),
    conflicts: {
      files: toStringArray(
        (record.conflicts as Record<string, unknown>)?.files,
      ).filter((file) => safeRelativePath(file)),
      symbols: toStringArray(
        (record.conflicts as Record<string, unknown>)?.symbols,
      ),
      dependencies: Array.isArray(
        (record.conflicts as Record<string, unknown>)?.dependencies,
      )
        ? (
            (record.conflicts as Record<string, unknown>)
              .dependencies as unknown[]
          )
            .map((item) => normalizeDependencyConflict(item))
            .filter((item) => item !== null)
        : [],
    },
  };
}

function normalizeRepo(value: Record<string, unknown>) {
  return {
    name: String(value.name ?? "repository"),
    branch: String(value.branch ?? ""),
    commit: String(value.commit ?? ""),
    fileCount: Number(value.fileCount ?? 0),
    totalBytes: Number(value.totalBytes ?? 0),
    languages: asStringNumberMap(value.languages),
    packageName:
      typeof value.packageName === "string" ? value.packageName : null,
    dependencies: asStringMap(value.dependencies),
    devDependencies: asStringMap(value.devDependencies),
  };
}

function normalizeFeature(value: unknown): FusionFeature | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const rawPath = typeof item.path === "string" ? item.path : "";
  const path = safeRelativePath(rawPath);
  if (!path) return null;
  const files = toStringArray(item.files).filter((file) =>
    safeRelativePath(file),
  );
  const extraFiles = toStringArray(item.extraFiles).filter((file) =>
    safeRelativePath(file),
  );
  return {
    id: String(item.id ?? path),
    name: String(item.name ?? path),
    path,
    kind:
      item.kind === "file" || item.kind === "group" ? item.kind : "directory",
    description: String(item.description ?? ""),
    files,
    extraFiles,
    fileCount: Number(item.fileCount ?? files.length),
    sizeBytes: Number(item.sizeBytes ?? 0),
    languages: toStringArray(item.languages),
    symbols: Array.isArray(item.symbols)
      ? item.symbols.flatMap((symbol) => {
          if (!symbol || typeof symbol !== "object") return [];
          const entry = symbol as Record<string, unknown>;
          const name = String(entry.name ?? "");
          if (!name) return [];
          return [
            {
              name,
              kind: String(entry.kind ?? "symbol"),
              file: String(entry.file ?? ""),
            },
          ];
        })
      : [],
    internalImports: toStringArray(item.internalImports).filter((file) =>
      safeRelativePath(file),
    ),
    externalDependencies: asStringMap(item.externalDependencies),
    conflictFiles: toStringArray(item.conflictFiles).filter((file) =>
      safeRelativePath(file),
    ),
    symbolConflicts: toStringArray(item.symbolConflicts),
    sharedWithBase: item.sharedWithBase === true,
  };
}

function normalizeDependencyConflict(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const name = String(item.name ?? "");
  if (!name) return null;
  return {
    name,
    base: String(item.base ?? ""),
    source: String(item.source ?? ""),
  };
}

function asStringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => typeof entry === "string")
      .map(([key, entry]) => [key, String(entry)]),
  );
}

function asStringNumberMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => typeof entry === "number")
      .map(([key, entry]) => [key, Number(entry)]),
  );
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}
