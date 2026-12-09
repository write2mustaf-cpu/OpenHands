import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GitService from "#/api/git-service/git-service.api";
import { useToolRepositoryValidation } from "#/hooks/use-tool-repository-validation";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

vi.mock("#/hooks/use-user-providers", () => ({
  useUserProviders: () => ({ providers: ["github"] }),
}));

const repository: ToolRepositorySpec = {
  id: "tool-1",
  url: "https://github.com/acme/tools",
  fullName: "acme/tools",
  provider: "github",
  ref: "",
  refType: "branch",
  localPath: "~/.openhands/tool-repos/acme-tools",
  validation: "idle",
  setupStatus: "idle",
};

describe("useToolRepositoryValidation", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("fills the default branch after validating the repository", async () => {
    vi.useFakeTimers();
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
    const onValidated = vi.fn();

    const { rerender } = renderHook(
      ({ repositories }: { repositories: ToolRepositorySpec[] }) =>
        useToolRepositoryValidation(repositories, true, onValidated),
      { initialProps: { repositories: [repository] } },
    );

    rerender({
      repositories: [{ ...repository, validation: "checking" }],
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(onValidated).toHaveBeenCalledWith(
      "tool-1",
      expect.objectContaining({
        validation: "ready",
        ref: "trunk",
        refType: "branch",
      }),
    );
  });
});
