export const DEFAULT_PYTHON_SERVICE_URL = "http://127.0.0.1:8765";

export interface PythonServiceHealth {
  status: "ok";
  service: string;
  version: string;
  python: string;
}

export interface PythonLanguageStat {
  name: string;
  files: number;
  bytes: number;
}

export interface PythonGitFile {
  status: string;
  path: string;
}

export interface PythonGitStatus {
  is_repo: boolean;
  branch: string | null;
  ahead?: number;
  behind?: number;
  dirty: boolean;
  files: PythonGitFile[];
}

export interface PythonProjectAnalysis {
  root: string;
  name: string;
  generated_at: string;
  file_count: number;
  total_bytes: number;
  truncated: boolean;
  languages: PythonLanguageStat[];
  manifests: string[];
  entrypoints: string[];
  top_level: { name: string; files: number }[];
  stack: string[];
  git: PythonGitStatus;
  symbols: {
    total: number;
    scanned_files: number;
    truncated: boolean;
    items: { path: string; kind: string; name: string; line: number }[];
  };
  has_tests: boolean;
  has_ci: boolean;
}

export interface PythonSearchMatch {
  path: string;
  line: number;
  text: string;
}

export class PythonServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "PythonServiceError";
    this.status = status;
    this.code = code;
  }
}

export function normalizePythonServiceUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new PythonServiceError(0, "invalid_url", "Service URL is required");
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new PythonServiceError(0, "invalid_url", "Enter a valid service URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PythonServiceError(
      0,
      "invalid_url",
      "Service URL must use http:// or https://",
    );
  }
  if (url.username || url.password) {
    throw new PythonServiceError(
      0,
      "invalid_url",
      "Do not put credentials in the service URL",
    );
  }
  if (url.search || url.hash) {
    throw new PythonServiceError(
      0,
      "invalid_url",
      "Service URL cannot include a query or fragment",
    );
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: {
    method?: "GET" | "POST";
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 8000,
  );
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.token?.trim()) {
    headers.Authorization = `Bearer ${options.token.trim()}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new PythonServiceError(
        0,
        "timeout",
        "The Python service timed out",
      );
    }
    throw new PythonServiceError(
      0,
      "network",
      "Could not reach the Python service",
    );
  } finally {
    clearTimeout(timeout);
  }

  const payload = (await response.json().catch(() => null)) as
    { error?: string; message?: string } | T | null;
  if (!response.ok) {
    const errorPayload = payload as { error?: string; message?: string } | null;
    throw new PythonServiceError(
      response.status,
      errorPayload?.error ?? "request_failed",
      errorPayload?.message ?? `Python service returned ${response.status}`,
    );
  }
  if (!payload) {
    throw new PythonServiceError(
      response.status,
      "invalid_response",
      "Python service returned an empty response",
    );
  }
  return payload as T;
}

export const PythonProjectService = {
  health(baseUrl: string, token = ""): Promise<PythonServiceHealth> {
    return request<PythonServiceHealth>(
      normalizePythonServiceUrl(baseUrl),
      "/health",
      {
        token,
      },
    );
  },

  analyze(
    baseUrl: string,
    path: string,
    options: { token?: string; maxFiles?: number } = {},
  ): Promise<PythonProjectAnalysis> {
    return request<PythonProjectAnalysis>(
      normalizePythonServiceUrl(baseUrl),
      "/v1/projects/analyze",
      {
        method: "POST",
        token: options.token,
        body: { path, max_files: options.maxFiles ?? 5000 },
      },
    );
  },

  search(
    baseUrl: string,
    path: string,
    query: string,
    options: {
      token?: string;
      maxResults?: number;
      caseSensitive?: boolean;
    } = {},
  ): Promise<{
    query: string;
    matches: PythonSearchMatch[];
    scanned_files: number;
    truncated: boolean;
  }> {
    return request(normalizePythonServiceUrl(baseUrl), "/v1/projects/search", {
      method: "POST",
      token: options.token,
      body: {
        path,
        query,
        max_results: options.maxResults ?? 100,
        case_sensitive: options.caseSensitive ?? false,
      },
    });
  },

  gitStatus(
    baseUrl: string,
    path: string,
    token = "",
  ): Promise<PythonGitStatus> {
    const url = new URL(normalizePythonServiceUrl(baseUrl));
    url.pathname = `${url.pathname}/v1/git/status`.replace(/\/+/g, "/");
    url.searchParams.set("path", path);
    return request<PythonGitStatus>(url.toString(), "", { token });
  },
};
