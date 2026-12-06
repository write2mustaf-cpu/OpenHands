import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils";
import {
  ConversationCommandMenu,
  type ConversationCommandItem,
} from "#/components/features/chat/conversation-command-menu";
import { useConversationCommandLogStore } from "#/stores/conversation-command-log-store";

function makeItems(onSelect: () => void): ConversationCommandItem[] {
  return [
    { id: "run-tests", label: "Run tests", icon: null, onSelect },
    { id: "workspace-files", label: "Files", icon: null, onSelect },
    { id: "compact-context", label: "Compact context", icon: null, onSelect },
  ];
}

async function openMenu() {
  await userEvent.click(
    screen.getByTestId("conversation-command-menu-trigger"),
  );
}

describe("ConversationCommandMenu", () => {
  beforeEach(() => {
    useConversationCommandLogStore.setState({ entries: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useConversationCommandLogStore.setState({ entries: [] });
  });

  it("puts recently used commands in a Recent group above the others", async () => {
    useConversationCommandLogStore.setState({
      entries: [
        {
          id: "1",
          commandId: "workspace-files",
          source: "user",
          permission: "read",
          at: 1,
        },
        {
          id: "2",
          commandId: "run-tests",
          source: "agent",
          permission: "read",
          at: 2,
        },
      ],
    });
    renderWithProviders(<ConversationCommandMenu items={makeItems(vi.fn())} />);

    await openMenu();

    const recent = screen.getByTestId("conversation-command-group-recent");
    const recentButtons = within(recent).getAllByRole("option");
    expect(recentButtons.map((button) => button.dataset.testid)).toEqual([
      "conversation-command-run-tests",
      "conversation-command-workspace-files",
    ]);
  });

  it("asks before running a destructive command", async () => {
    const onSelect = vi.fn();
    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    renderWithProviders(
      <ConversationCommandMenu items={makeItems(onSelect)} />,
    );

    await openMenu();
    await userEvent.click(
      screen.getByTestId("conversation-command-compact-context"),
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByTestId("conversation-command-compact-context"),
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("searches translated and Arabic keywords from the registry", async () => {
    renderWithProviders(<ConversationCommandMenu items={makeItems(vi.fn())} />);
    await openMenu();

    await userEvent.type(screen.getByRole("combobox"), "اختبار");

    expect(
      screen.getByTestId("conversation-command-run-tests"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("conversation-command-workspace-files"),
    ).not.toBeInTheDocument();
  });
});
