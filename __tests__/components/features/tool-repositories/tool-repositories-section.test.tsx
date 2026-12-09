import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ToolRepositoriesSection } from "#/components/features/tool-repositories/tool-repositories-section";
import GitService from "#/api/git-service/git-service.api";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("#/hooks/use-user-providers", () => ({
  useUserProviders: () => ({ providers: ["github"] }),
}));

function Harness({ projectRepository }: { projectRepository?: string }) {
  const [repositories, setRepositories] = useState<ToolRepositorySpec[]>([]);
  return (
    <ToolRepositoriesSection
      repositories={repositories}
      onChange={setRepositories}
      projectRepository={projectRepository}
    />
  );
}

describe("ToolRepositoriesSection", () => {
  it("adds up to three repositories and removes one", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const add = screen.getByTestId("add-tool-repository-button");
    await user.click(add);
    await user.click(add);
    await user.click(add);

    expect(screen.getByTestId("tool-repository-row-2")).toBeInTheDocument();
    expect(add).toBeDisabled();
    expect(screen.getByTestId("tool-repository-row-0")).toHaveTextContent(
      "TOOL_REPOSITORIES$READ_ONLY",
    );

    await user.click(screen.getByTestId("remove-tool-repository-1"));
    expect(
      screen.queryByTestId("tool-repository-row-2"),
    ).not.toBeInTheDocument();
    expect(add).not.toBeDisabled();
  });

  it("validates a pasted clone URL and fills the default branch", async () => {
    const user = userEvent.setup();
    vi.spyOn(GitService, "searchGitRepositories").mockResolvedValue({
      items: [
        {
          id: "1",
          full_name: "acme/tools",
          main_branch: "trunk",
          git_provider: "github",
        },
      ],
      has_next_page: false,
    } as never);
    render(<Harness />);

    await user.click(screen.getByTestId("add-tool-repository-button"));
    const url = screen.getByTestId("tool-repository-url-0");
    await user.type(url, "https://github.com/acme/tools.git");
    await user.tab();

    expect(
      await screen.findByText("TOOL_REPOSITORIES$READY", {}, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("tool-repository-ref-0")).toHaveValue("trunk");
  });

  it("retries validation after a transient failure", async () => {
    const user = userEvent.setup();
    vi.spyOn(GitService, "searchGitRepositories")
      .mockRejectedValueOnce({ status: 500 })
      .mockResolvedValue({
        items: [
          {
            id: "1",
            full_name: "acme/tools",
            main_branch: "main",
            git_provider: "github",
          },
        ],
        has_next_page: false,
      } as never);
    render(<Harness />);

    await user.click(screen.getByTestId("add-tool-repository-button"));
    const url = screen.getByTestId("tool-repository-url-0");
    await user.type(url, "https://github.com/acme/tools");
    await user.tab();
    expect(
      await screen.findAllByText(
        "TOOL_REPOSITORIES$ERROR_NETWORK",
        {},
        { timeout: 2000 },
      ),
    ).not.toHaveLength(0);

    await user.click(url);
    await user.tab();
    expect(
      await screen.findAllByText(
        "TOOL_REPOSITORIES$READY",
        {},
        { timeout: 2000 },
      ),
    ).not.toHaveLength(0);
  });

  it("parses a pasted clone URL and flags the project duplicate", async () => {
    const user = userEvent.setup();
    render(<Harness projectRepository="acme/app" />);

    await user.click(screen.getByTestId("add-tool-repository-button"));
    const url = screen.getByTestId("tool-repository-url-0");
    await user.type(url, "https://github.com/acme/tools.git");
    await user.tab();

    await waitFor(() =>
      expect(url).toHaveValue("https://github.com/acme/tools.git"),
    );

    const duplicateUrl = screen.getByTestId("tool-repository-url-0");
    await user.clear(duplicateUrl);
    await user.type(duplicateUrl, "git@github.com:acme/app.git");
    await user.tab();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "TOOL_REPOSITORIES$ERROR_DUPLICATE",
    );
  });
});
