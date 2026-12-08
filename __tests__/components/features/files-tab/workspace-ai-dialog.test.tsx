import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WorkspaceAiDialog } from "#/components/features/files-tab/workspace-ai-dialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("WorkspaceAiDialog", () => {
  it("does not close while the request is being sent", () => {
    const onClose = vi.fn();
    render(
      <WorkspaceAiDialog
        mode="file"
        path="src/main.ts"
        selectedPaths={[]}
        onClose={onClose}
        onSend={() => new Promise<void>(() => {})}
      />,
    );

    const prompt = screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD");
    fireEvent.change(prompt, { target: { value: "Refactor this" } });
    fireEvent.keyDown(prompt, { key: "Enter", ctrlKey: true });

    expect(screen.getByText("BUTTON$CANCEL").closest("button")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sends once when Enter is pressed repeatedly before the request settles", () => {
    const onSend = vi.fn(() => new Promise<void>(() => {}));
    render(
      <WorkspaceAiDialog
        mode="file"
        path="src/main.ts"
        selectedPaths={[]}
        onClose={vi.fn()}
        onSend={onSend}
      />,
    );

    const prompt = screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD");
    fireEvent.change(prompt, { target: { value: "Refactor this" } });
    fireEvent.keyDown(prompt, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(prompt, { key: "Enter", ctrlKey: true });

    expect(onSend).toHaveBeenCalledTimes(1);
  });
});
