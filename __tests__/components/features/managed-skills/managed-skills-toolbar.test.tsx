import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ManagedSkillsToolbar } from "#/components/features/managed-skills/managed-skills-toolbar";

function renderToolbar(
  overrides: Partial<React.ComponentProps<typeof ManagedSkillsToolbar>> = {},
) {
  const props = {
    query: "",
    onQueryChange: vi.fn(),
    filter: "all" as const,
    onFilterChange: vi.fn(),
    sort: "recent" as const,
    onSortChange: vi.fn(),
    selectedCount: 0,
    canBulkDelete: false,
    allSelected: false,
    onToggleSelectAll: vi.fn(),
    onBulkEnable: vi.fn(),
    onBulkDisable: vi.fn(),
    onBulkDelete: vi.fn(),
    onClearSelection: vi.fn(),
    ...overrides,
  };
  renderWithProviders(<ManagedSkillsToolbar {...props} />);
  return props;
}

describe("ManagedSkillsToolbar", () => {
  it("labels the clear-search control as a search action", async () => {
    const user = userEvent.setup();
    const props = renderToolbar({ query: "review" });

    await user.click(
      screen.getByRole("button", {
        name: "COMMAND_MENU$CLEAR_SEARCH_LABEL",
      }),
    );

    expect(props.onQueryChange).toHaveBeenCalledWith("");
  });

  it("switches the select-all control to clear-selection when all are selected", () => {
    renderToolbar({ allSelected: true, selectedCount: 2 });

    expect(screen.getByTestId("managed-skills-select-all")).toHaveTextContent(
      "COMMON$CLEAR_SELECTION",
    );
  });

  it("disables bulk delete when no selected skill can be deleted", () => {
    renderToolbar({ selectedCount: 1, canBulkDelete: false });

    expect(
      screen.getByRole("button", { name: "BUTTON$DELETE" }),
    ).toBeDisabled();
  });
});
