import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationGitMenuSection } from "#/components/features/conversation/conversation-git-menu-section";

const sendGitPromptMock = vi.hoisted(() => vi.fn());
const onCloseMock = vi.hoisted(() => vi.fn());
const onConnectRepositoryMock = vi.hoisted(() => vi.fn());

const conversationState = vi.hoisted(() => ({
  selected_repository: "openhands/agent-canvas" as string | null,
  selected_branch: "main" as string | null,
  git_provider: "github" as string | null,
  git_provider_id: 1 as number | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("#/hooks/use-git-prompt-sender", () => ({
  useGitPromptSender: () => sendGitPromptMock,
}));

vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => ({
    data: {
      id: "conversation-1",
      ...conversationState,
    },
  }),
}));

vi.mock("#/hooks/query/use-task-polling", () => ({
  useTaskPolling: () => ({ repositoryInfo: undefined }),
}));

vi.mock("#/hooks/query/use-local-git-info", () => ({
  useLocalGitInfo: () => ({ data: null }),
}));

vi.mock("#/hooks/query/use-settings", () => ({
  useSettings: () => ({
    data: { provider_tokens_set: { github: "https://github.com" } },
  }),
}));

vi.mock("#/hooks/use-user-providers", () => ({
  useUserProviders: () => ({ providers: ["github"] }),
}));

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => ({ backend: { kind: "cloud" }, orgId: null }),
}));

vi.mock("#/hooks/use-is-archived-conversation", () => ({
  useIsArchivedConversation: () => false,
}));

vi.mock("#/hooks/use-unified-websocket-status", () => ({
  useUnifiedWebSocketStatus: () => "OPEN",
}));

vi.mock("#/contexts/conversation-websocket-context", () => ({
  useConversationWebSocket: () => ({ isLoadingHistory: false }),
}));

vi.mock("#/api/conversation-metadata-store", () => ({
  getStoredConversationMetadata: () => null,
}));

vi.mock("#/hooks/query/use-search-branches", () => ({
  useSearchBranches: (_repository: string, query: string) => ({
    data: query ? [{ name: "feature/chat-menu" }] : [],
    isFetching: false,
  }),
}));

vi.mock("#/hooks/query/use-repository-branches", () => ({
  useRepositoryBranchesPaginated: () => ({
    data: {
      pages: [
        {
          items: [{ name: "main" }, { name: "develop" }],
          next_page_id: null,
        },
      ],
    },
    isLoading: false,
    isError: false,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
}));

vi.mock("#/components/shared/git-provider-icon", () => ({
  GitProviderIcon: () => <span data-testid="git-provider-icon" />,
}));

function renderSection() {
  return render(
    <ConversationGitMenuSection
      onClose={onCloseMock}
      onConnectRepository={onConnectRepositoryMock}
    />,
  );
}

describe("ConversationGitMenuSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    conversationState.selected_repository = "openhands/agent-canvas";
    conversationState.selected_branch = "main";
    conversationState.git_provider = "github";
    conversationState.git_provider_id = 1;
  });

  it("shows the repository, current branch, and grouped Git actions", () => {
    renderSection();

    expect(screen.getByText("openhands/agent-canvas")).toBeInTheDocument();
    expect(screen.getAllByText("main").length).toBeGreaterThan(0);
    expect(screen.getByTestId("git-menu-sync")).toBeInTheDocument();
    expect(screen.getByTestId("git-menu-commit")).toBeInTheDocument();
    expect(screen.getByTestId("git-menu-create-pr")).toBeInTheDocument();
  });

  it("sends the sync prompt and closes the menu", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByTestId("git-menu-sync"));

    expect(sendGitPromptMock).toHaveBeenCalledTimes(1);
    expect(sendGitPromptMock.mock.calls[0][0]).toContain("sync");
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });

  it("expands branches and switches to the chosen branch", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByTestId("git-menu-branch"));
    await user.click(screen.getByTestId("git-menu-branch-develop"));

    expect(sendGitPromptMock).toHaveBeenCalledTimes(1);
    expect(sendGitPromptMock.mock.calls[0][0]).toContain("develop");
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });

  it("filters the branch list with the search field", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByTestId("git-menu-branch"));
    expect(
      screen.queryByTestId("git-menu-branch-feature/chat-menu"),
    ).not.toBeInTheDocument();

    await user.type(
      screen.getByRole("searchbox", {
        name: "CONVERSATION$GIT_SEARCH_BRANCHES",
      }),
      "feature",
    );

    expect(
      await screen.findByTestId("git-menu-branch-feature/chat-menu"),
    ).toBeInTheDocument();
  });

  it("offers to connect a repository when none is selected", async () => {
    conversationState.selected_repository = null;
    conversationState.selected_branch = null;
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByTestId("git-menu-repository"));

    expect(onConnectRepositoryMock).toHaveBeenCalledTimes(1);
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });
});
