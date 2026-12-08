import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { UnsavedChangesDialog } from "#/components/features/files-tab/unsaved-changes-dialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("UnsavedChangesDialog", () => {
  it("ignores Escape while a save is in progress", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <UnsavedChangesDialog
        path="src/main.ts"
        onCancel={onCancel}
        onDiscard={vi.fn()}
        onSave={() => new Promise<void>(() => {})}
      />,
    );

    await user.click(screen.getByText("WORKSPACE$SAVE_AND_CLOSE"));
    fireEvent.keyDown(window, { key: "Escape" });

    expect(onCancel).not.toHaveBeenCalled();
  });
});
