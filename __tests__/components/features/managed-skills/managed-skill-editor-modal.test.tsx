import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ManagedSkillEditorModal } from "#/components/features/managed-skills/managed-skill-editor-modal";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";

const initialState = {
  skills: [],
  revision: 0,
  conversationOverrides: {},
  lastRunByConversation: {},
  lastCloudSyncAt: null,
  cloudCache: [],
  draft: null,
};

describe("ManagedSkillEditorModal", () => {
  beforeEach(() => {
    useManagedSkillsStore.setState(initialState);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps unsaved edits as a draft when the editor closes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();

    const first = renderWithProviders(
      <ManagedSkillEditorModal
        skill={null}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    await user.type(
      screen.getByTestId("managed-skill-editor-name"),
      "Draft skill",
    );
    await user.type(
      screen.getByTestId("managed-skill-editor-instructions"),
      "Follow the draft.",
    );

    await waitFor(() =>
      expect(useManagedSkillsStore.getState().draft).toMatchObject({
        name: "Draft skill",
        instructions: "Follow the draft.",
      }),
    );

    await user.click(screen.getByRole("button", { name: "BUTTON$CANCEL" }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
    first.unmount();

    renderWithProviders(
      <ManagedSkillEditorModal
        skill={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByTestId("managed-skill-editor-name")).toHaveValue(
      "Draft skill",
    );
    expect(screen.getByTestId("managed-skill-editor-instructions")).toHaveValue(
      "Follow the draft.",
    );
  });

  it("keeps the current content when a template change is cancelled", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(false);

    renderWithProviders(
      <ManagedSkillEditorModal
        skill={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    const instructions = screen.getByTestId(
      "managed-skill-editor-instructions",
    );
    await user.type(instructions, "Keep me.");

    await user.selectOptions(
      screen.getByTestId("managed-skill-editor-template"),
      "code-review",
    );

    expect(window.confirm).toHaveBeenCalled();
    expect(instructions).toHaveValue("Keep me.");
    expect(screen.getByTestId("managed-skill-editor-template")).toHaveValue(
      "blank",
    );
  });
});
