import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { WorkspaceFileOperationDialog } from "#/components/features/files-tab/workspace-file-operation-dialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("WorkspaceFileOperationDialog", () => {
  it("submits once and stays open while the operation runs", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => new Promise<void>(() => {}));
    const onClose = vi.fn();
    render(
      <WorkspaceFileOperationDialog
        operation="rename"
        path="src/main.ts"
        initialValue="src/main.ts"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    const input = screen.getByDisplayValue("src/main.ts");
    fireEvent.change(input, { target: { value: "src/renamed.ts" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText("BUTTON$CANCEL").closest("button")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "WORKSPACE$RENAME" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
