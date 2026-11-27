import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "#/mocks/node";
import {
  PythonProjectService,
  PythonServiceError,
  formatBytes,
  normalizePythonServiceUrl,
} from "./python-project-service.api";

const BASE = "http://127.0.0.1:8765";

describe("Python project service client", () => {
  it("normalizes base URLs and rejects unsafe forms", () => {
    expect(normalizePythonServiceUrl("http://127.0.0.1:8765/")).toBe(BASE);
    expect(normalizePythonServiceUrl("https://example.test/api/")).toBe(
      "https://example.test/api",
    );
    expect(() => normalizePythonServiceUrl("ftp://example.test")).toThrow(
      PythonServiceError,
    );
    expect(() =>
      normalizePythonServiceUrl("http://user:pass@example.test"),
    ).toThrow(PythonServiceError);
  });

  it("formats file sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
  });

  it("sends the token and returns health", async () => {
    server.use(
      http.get(`${BASE}/health`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe("Bearer secret");
        return HttpResponse.json({
          status: "ok",
          service: "agent-canvas-python",
          version: "1.0.0",
          python: "3.13.0",
        });
      }),
    );

    await expect(
      PythonProjectService.health(BASE, "secret"),
    ).resolves.toMatchObject({
      status: "ok",
      python: "3.13.0",
    });
  });

  it("posts a bounded analysis request", async () => {
    server.use(
      http.post(`${BASE}/v1/projects/analyze`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        expect(body).toEqual({ path: "/workspace/demo", max_files: 5000 });
        return HttpResponse.json({
          root: "/workspace/demo",
          name: "demo",
          generated_at: "2026-01-01T00:00:00Z",
          file_count: 2,
          total_bytes: 1024,
          truncated: false,
          languages: [{ name: "Python", files: 1, bytes: 512 }],
          manifests: ["package.json"],
          entrypoints: [],
          top_level: [],
          stack: ["Python"],
          git: { is_repo: false, branch: null, dirty: false, files: [] },
          symbols: { total: 1, scanned_files: 1, truncated: false, items: [] },
          has_tests: false,
          has_ci: false,
        });
      }),
    );

    await expect(
      PythonProjectService.analyze(BASE, "/workspace/demo"),
    ).resolves.toMatchObject({ name: "demo", file_count: 2 });
  });

  it("surfaces structured service errors", async () => {
    server.use(
      http.post(`${BASE}/v1/projects/analyze`, () =>
        HttpResponse.json(
          { error: "workspace_rejected", message: "outside roots" },
          { status: 403 },
        ),
      ),
    );

    await expect(
      PythonProjectService.analyze(BASE, "/etc"),
    ).rejects.toMatchObject({
      status: 403,
      code: "workspace_rejected",
      message: "outside roots",
    });
  });
});
