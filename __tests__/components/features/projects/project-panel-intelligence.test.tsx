import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectPanelIntelligence } from "#/components/features/projects/project-panel/project-panel-intelligence";
import {
  PythonProjectService,
  type PythonProjectAnalysis,
} from "#/api/python-service/python-project-service.api";

const ANALYSIS: PythonProjectAnalysis = {
  root: "/workspace/demo",
  name: "demo",
  generated_at: "2026-01-01T00:00:00Z",
  file_count: 12,
  total_bytes: 2048,
  truncated: false,
  languages: [{ name: "Python", files: 3, bytes: 1024 }],
  manifests: ["pyproject.toml"],
  entrypoints: [],
  top_level: [],
  stack: ["Python", "React"],
  git: {
    is_repo: true,
    branch: "main",
    dirty: true,
    files: [{ status: "M", path: "src/app.py" }],
  },
  symbols: { total: 7, scanned_files: 3, truncated: false, items: [] },
  has_tests: true,
  has_ci: false,
};

function renderPanel(workingDir: string | undefined, isActive = true) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <ProjectPanelIntelligence workingDir={workingDir} isActive={isActive} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProjectPanelIntelligence", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("analyzes the conversation workspace with the configured service", async () => {
    const analyze = vi
      .spyOn(PythonProjectService, "analyze")
      .mockResolvedValue(ANALYSIS);

    renderPanel("/workspace/demo");

    await waitFor(() =>
      expect(analyze).toHaveBeenCalledWith(
        "http://127.0.0.1:8765",
        "/workspace/demo",
        { token: "" },
      ),
    );
    const panel = screen.getByTestId("project-intelligence");
    expect(await screen.findByText("12")).toBeInTheDocument();
    expect(panel).toHaveTextContent("2.0 KB");
    expect(panel).toHaveTextContent("Python (3)");
    expect(panel).toHaveTextContent("7");
    expect(panel).toHaveTextContent("main · 1 SETTINGS$PYTHON_DIRTY");
    expect(panel).toHaveTextContent("React");
  });

  it("does not analyze until the tab is active", async () => {
    const analyze = vi
      .spyOn(PythonProjectService, "analyze")
      .mockResolvedValue(ANALYSIS);

    renderPanel("/workspace/demo", false);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(analyze).not.toHaveBeenCalled();
  });

  it("explains when the conversation has no workspace", () => {
    renderPanel(undefined);
    expect(screen.getByTestId("project-intelligence-empty")).toHaveTextContent(
      "PROJECTS$INTELLIGENCE_EMPTY",
    );
  });
});
