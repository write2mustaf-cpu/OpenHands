import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ConversationOverviewDiffsRow } from "#/components/features/conversation/conversation-overview-diffs-row";

const navigateToTabMock = vi.fn();
const closeDrawerMock = vi.fn();

vi.mock("#/hooks/use-conversation-overview-git-diff-stats", () => ({
  useConversationOverviewGitDiffStats: () => ({
    additions: 12,
    deletions: 4,
    changeCount: 2,
    isLoading: false,
    isError: false,
  }),
}));

const navigateToChangesMock = vi.fn();

vi.mock("#/hooks/use-select-conversation-tab", () => ({
  useSelectConversationTab: () => ({
    navigateToTab: navigateToTabMock,
    navigateToChanges: navigateToChangesMock,
  }),
}));

vi.mock(
  "#/components/features/conversation/conversation-overview-drawer-context",
  () => ({
    useConversationOverviewDrawerOptional: () => ({
      section: "pull_requests",
      openSection: vi.fn(),
      closeDrawer: closeDrawerMock,
    }),
  }),
);

describe("ConversationOverviewDiffsRow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the diff numbers without duplicating Git actions", () => {
    render(<ConversationOverviewDiffsRow />);

    expect(
      screen.getByTestId("conversation-overview-diffs-additions"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("conversation-overview-diffs-deletions"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("conversation-overview-diffs-git-action"),
    ).not.toBeInTheDocument();
  });

  it("opens Diff view and closes open drawers when the changes label is clicked", async () => {
    const user = userEvent.setup();
    render(<ConversationOverviewDiffsRow />);

    await user.click(screen.getByTestId("conversation-overview-diffs"));

    expect(closeDrawerMock).toHaveBeenCalled();
    expect(navigateToChangesMock).toHaveBeenCalled();
    expect(navigateToTabMock).not.toHaveBeenCalled();
  });

  it("keeps the full-row hover treatment on the changes row", () => {
    render(<ConversationOverviewDiffsRow />);

    const row = screen.getByTestId("conversation-overview-diffs").closest("li");
    expect(row).toHaveClass("hover:bg-contrast/5");
  });
});
