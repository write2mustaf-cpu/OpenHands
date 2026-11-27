import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "#/mocks/node";
import { NativeRuntimeSettings } from "#/components/features/settings/native-runtime/native-runtime-settings";

describe("NativeRuntimeSettings", () => {
  it("explains the web limitation and analyzes a workspace through the Python service", async () => {
    server.use(
      http.post("http://127.0.0.1:8765/v1/projects/analyze", () =>
        HttpResponse.json({
          root: "/workspace/demo",
          name: "demo",
          generated_at: "2026-01-01T00:00:00Z",
          file_count: 2,
          total_bytes: 2048,
          truncated: false,
          languages: [{ name: "Python", files: 2, bytes: 2048 }],
          manifests: ["pyproject.toml"],
          entrypoints: [],
          top_level: [],
          stack: ["Python"],
          git: { is_repo: false, branch: null, dirty: false, files: [] },
          symbols: { total: 1, scanned_files: 1, truncated: false, items: [] },
          has_tests: true,
          has_ci: false,
        }),
      ),
    );

    render(<NativeRuntimeSettings />);

    expect(screen.getByText("SETTINGS$NATIVE_NOT_ANDROID")).toBeInTheDocument();
    const analyze = screen.getByRole("button", {
      name: "SETTINGS$PYTHON_ANALYZE",
    });
    expect(analyze).toBeDisabled();

    fireEvent.change(screen.getByTestId("python-workspace-path-input"), {
      target: { value: "/workspace/demo" },
    });
    expect(analyze).toBeEnabled();
    fireEvent.click(analyze);

    await waitFor(() => {
      expect(screen.getByTestId("python-analysis")).toBeInTheDocument();
    });
    expect(screen.getByTestId("python-analysis")).toHaveTextContent("2");
    expect(screen.getByTestId("python-analysis")).toHaveTextContent(
      "Python (2)",
    );
  });
});
