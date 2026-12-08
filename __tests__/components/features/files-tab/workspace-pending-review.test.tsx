import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspacePendingReviewDialog } from "#/components/features/files-tab/workspace-pending-review";
import { useWorkspaceEditorStore } from "#/stores/workspace-editor-store";

vi.mock("@monaco-editor/react", () => ({
  DiffEditor: () => null,
}));

const useWorkspaceFileContentMock = vi.fn();
vi.mock("#/hooks/query/use-workspace-file-content", () => ({
  useWorkspaceFileContent: (path: string) => useWorkspaceFileContentMock(path),
}));

const useSaveWorkspaceFileMock = vi.fn();
vi.mock("#/hooks/mutation/use-workspace-file-mutations", () => ({
  useSaveWorkspaceFile: () => useSaveWorkspaceFileMock(),
}));

vi.mock("#/hooks/use-breakpoint", () => ({
  useBreakpoint: () => false,
}));

vi.mock("#/hooks/use-color-theme", () => ({
  useColorTheme: () => "ios",
  useColorThemeAppearance: () => "dark",
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  useWorkspaceEditorStore.setState({
    buffers: {},
    selections: {},
    pendingEdits: {},
  });
  useWorkspaceFileContentMock.mockReset().mockReturnValue({
    data: {
      path: "src/a.ts",
      kind: "text",
      text: "changed",
      staticUrl: "http://localhost/a.ts",
      mimeType: "text/plain",
    },
    isLoading: false,
  });
  useSaveWorkspaceFileMock.mockReset();
});

describe("WorkspacePendingReviewDialog", () => {
  it("locks accept and close while rejecting every edit", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    useSaveWorkspaceFileMock.mockReturnValue({
      mutateAsync: vi.fn(() => new Promise<void>(() => {})),
    });
    useWorkspaceEditorStore
      .getState()
      .setPendingEdit("src/a.ts", "before a", "AI");
    useWorkspaceEditorStore
      .getState()
      .setPendingEdit("src/b.ts", "before b", "AI");

    render(<WorkspacePendingReviewDialog onClose={onClose} />);
    await user.click(screen.getByText("WORKSPACE$AI_REJECT_ALL"));

    expect(
      screen.getByText("WORKSPACE$AI_ACCEPT_ALL").closest("button"),
    ).toBeDisabled();
    expect(
      screen.getByLabelText("BUTTON$CANCEL").closest("button"),
    ).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps only the pending edits that failed to revert", async () => {
    const user = userEvent.setup();
    const saveMutate = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("write failed"));
    useSaveWorkspaceFileMock.mockReturnValue({ mutateAsync: saveMutate });
    useWorkspaceEditorStore
      .getState()
      .setPendingEdit("src/a.ts", "before a", "AI");
    useWorkspaceEditorStore
      .getState()
      .setPendingEdit("src/b.ts", "before b", "AI");

    render(<WorkspacePendingReviewDialog onClose={vi.fn()} />);
    await user.click(screen.getByText("WORKSPACE$AI_REJECT_ALL"));

    await waitFor(() => expect(saveMutate).toHaveBeenCalledTimes(2));
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/a.ts"],
    ).toBeUndefined();
    expect(useWorkspaceEditorStore.getState().pendingEdits["src/b.ts"]).toEqual(
      expect.objectContaining({ before: "before b" }),
    );
  });
});
