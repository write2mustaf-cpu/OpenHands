import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspaceEditor } from "#/components/features/files-tab/workspace-editor";
import { WorkspaceEditorPane } from "#/components/features/files-tab/workspace-editor-pane";
import {
  DEFAULT_EDITOR_VIEW_PREFERENCES,
  useWorkspaceEditorStore,
} from "#/stores/workspace-editor-store";

const editorHarness = vi.hoisted(() => {
  const listeners: {
    cursor?: (event: {
      position: { lineNumber: number; column: number };
    }) => void;
    content?: () => void;
    selection?: () => void;
  } = {};
  const model = {
    getLineCount: () => 3,
    getValueInRange: () => "",
  };
  const editor = {
    addCommand: () => {},
    focus: () => {},
    getModel: () => model,
    getPosition: () => ({ lineNumber: 2, column: 5 }),
    getSelection: () => null,
    onDidChangeCursorPosition: (
      callback: (event: {
        position: { lineNumber: number; column: number };
      }) => void,
    ) => {
      listeners.cursor = callback;
    },
    onDidChangeCursorSelection: (callback: () => void) => {
      listeners.selection = callback;
    },
    onDidChangeModelContent: (callback: () => void) => {
      listeners.content = callback;
    },
  };
  return {
    editor,
    listeners,
    monaco: { KeyCode: { KeyS: 2 }, KeyMod: { CtrlCmd: 1 } },
  };
});

vi.mock("@monaco-editor/react", async () => {
  const React = await import("react");
  return {
    default: (props: {
      language?: string;
      onChange?: (value: string) => void;
      onMount?: (editor: unknown, monaco: unknown) => void;
      options?: {
        fontSize?: number;
        minimap?: { enabled?: boolean };
        wordWrap?: string;
      };
      value?: string;
    }) => {
      React.useEffect(() => {
        props.onMount?.(editorHarness.editor, editorHarness.monaco);
      }, []);
      return React.createElement("textarea", {
        "data-testid": "mock-monaco",
        "data-font-size": String(props.options?.fontSize),
        "data-language": props.language,
        "data-minimap": String(props.options?.minimap?.enabled),
        "data-word-wrap": props.options?.wordWrap,
        value: props.value,
        onChange: (event: { target: { value: string } }) =>
          props.onChange?.(event.target.value),
      });
    },
  };
});

const toastMocks = vi.hoisted(() => ({
  displayErrorToast: vi.fn(),
  displaySuccessToast: vi.fn(),
}));

vi.mock("#/utils/custom-toast-handlers", () => ({
  displayErrorToast: (...args: unknown[]) =>
    toastMocks.displayErrorToast(...args),
  displaySuccessToast: (...args: unknown[]) =>
    toastMocks.displaySuccessToast(...args),
}));

const useWorkspaceFileContentMock = vi.fn();
const useWorkspaceFileContentFetcherMock = vi.fn();
const fetchFileContentMock = vi.fn();
const useSaveWorkspaceFileMock = vi.fn();
const useWorkspaceFileMutationsMock = vi.fn();

vi.mock("#/hooks/query/use-workspace-file-content", () => ({
  useWorkspaceFileContent: (path: string) => useWorkspaceFileContentMock(path),
  useWorkspaceFileContentFetcher: () => useWorkspaceFileContentFetcherMock(),
}));

vi.mock("#/hooks/mutation/use-workspace-file-mutations", () => ({
  useSaveWorkspaceFile: () => useSaveWorkspaceFileMock(),
  useWorkspaceFileMutations: () => useWorkspaceFileMutationsMock(),
}));

vi.mock("#/hooks/use-breakpoint", () => ({
  useBreakpoint: () => false,
}));

vi.mock("#/hooks/use-color-theme", () => ({
  useColorTheme: () => "ios",
  useColorThemeAppearance: () => "dark",
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${options.line}:${options.column}` : key,
  }),
}));

const TEXT_FILE = {
  data: {
    path: "src/main.ts",
    kind: "text",
    text: "one\ntwo\nthree",
    staticUrl: "http://localhost/api/workspace/src/main.ts",
    mimeType: "text/plain",
  },
  isLoading: false,
  isError: false,
};

function resetStore() {
  localStorage.clear();
  useWorkspaceEditorStore.setState({
    buffers: {},
    selections: {},
    pendingEdits: {},
    splitPath: null,
    autosave: false,
    viewPreferences: DEFAULT_EDITOR_VIEW_PREFERENCES,
    selectionMode: false,
    selectedPaths: [],
  });
}

beforeEach(() => {
  resetStore();
  useWorkspaceFileContentMock.mockReset().mockReturnValue(TEXT_FILE);
  fetchFileContentMock.mockReset().mockResolvedValue(TEXT_FILE.data);
  useWorkspaceFileContentFetcherMock
    .mockReset()
    .mockReturnValue(fetchFileContentMock);
  useSaveWorkspaceFileMock.mockReset().mockReturnValue({
    isPending: false,
    mutateAsync: vi.fn().mockResolvedValue(undefined),
  });
  useWorkspaceFileMutationsMock.mockReset().mockReturnValue({});
  toastMocks.displayErrorToast.mockClear();
  toastMocks.displaySuccessToast.mockClear();
});

describe("WorkspaceEditorPane", () => {
  it("shows language, line count, cursor, and the saved state", async () => {
    render(<WorkspaceEditorPane path="src/main.ts" />);

    const status = await screen.findByTestId("workspace-editor-status");
    await waitFor(() =>
      expect(status).toHaveTextContent("WORKSPACE$CURSOR_POSITION:2:5"),
    );

    expect(status).toHaveTextContent("3");
    expect(status).toHaveTextContent("WORKSPACE$SAVED");
    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-language",
      "typescript",
    );
    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-word-wrap",
      "on",
    );
    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-font-size",
      "13",
    );
    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-minimap",
      "true",
    );
  });

  it("retries a failed file load from the error state", async () => {
    // Arrange
    const user = userEvent.setup();
    const refetch = vi.fn().mockResolvedValue(undefined);
    useWorkspaceFileContentMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("network down"),
      refetch,
    });

    // Act
    render(<WorkspaceEditorPane path="src/main.ts" />);
    await user.click(screen.getByTestId("workspace-editor-retry"));

    // Assert
    expect(screen.getByTestId("file-content-viewer-error")).toHaveTextContent(
      "network down",
    );
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("does not send an AI request when a dirty file fails to save", async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockRejectedValue(new Error("disk full"));
    useSaveWorkspaceFileMock.mockReturnValue({
      isPending: false,
      mutateAsync,
    });
    useWorkspaceEditorStore
      .getState()
      .initializeBuffer("src/main.ts", "one\ntwo\nthree");
    useWorkspaceEditorStore
      .getState()
      .updateBufferValue("src/main.ts", "unsaved edit");

    render(
      <WorkspaceEditor
        path="src/main.ts"
        openPaths={["src/main.ts"]}
        onSelectPath={vi.fn()}
        onClosePath={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "WORKSPACE$AI_EDIT" }));
    await user.click(screen.getByText("WORKSPACE$AI_EDIT_FILE"));
    fireEvent.change(screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD"), {
      target: { value: "Fix the bug" },
    });
    await user.click(screen.getByText("WORKSPACE$AI_SEND"));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        path: "src/main.ts",
        content: "unsaved edit",
      }),
    );
    expect(toastMocks.displayErrorToast).toHaveBeenCalledWith(
      "WORKSPACE$ERROR",
    );
    expect(
      screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD"),
    ).toBeInTheDocument();
  });

  it("uses the on-disk baseline for selected files that are not open", async () => {
    const user = userEvent.setup();
    useWorkspaceEditorStore.getState().setSelectionMode(true);
    useWorkspaceEditorStore.getState().toggleSelectedPath("src/other.ts");

    render(
      <WorkspaceEditor
        path="src/main.ts"
        openPaths={["src/main.ts"]}
        onSelectPath={vi.fn()}
        onClosePath={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "WORKSPACE$AI_EDIT" }));
    await user.click(screen.getByText("WORKSPACE$AI_EDIT_SELECTED_FILES"));
    fireEvent.change(screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD"), {
      target: { value: "Improve these files" },
    });
    await user.click(screen.getByText("WORKSPACE$AI_SEND"));

    await waitFor(() =>
      expect(fetchFileContentMock).toHaveBeenCalledWith("src/other.ts"),
    );
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/other.ts"]?.before,
    ).toBe(TEXT_FILE.data.text);
  });

  it("does not send an AI request when a selected file baseline cannot be read", async () => {
    const user = userEvent.setup();
    fetchFileContentMock.mockRejectedValueOnce(new Error("read failed"));
    useWorkspaceEditorStore.getState().setSelectionMode(true);
    useWorkspaceEditorStore.getState().toggleSelectedPath("src/other.ts");

    render(
      <WorkspaceEditor
        path="src/main.ts"
        openPaths={["src/main.ts"]}
        onSelectPath={vi.fn()}
        onClosePath={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "WORKSPACE$AI_EDIT" }));
    await user.click(screen.getByText("WORKSPACE$AI_EDIT_SELECTED_FILES"));
    fireEvent.change(screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD"), {
      target: { value: "Improve these files" },
    });
    await user.click(screen.getByText("WORKSPACE$AI_SEND"));

    await waitFor(() =>
      expect(toastMocks.displayErrorToast).toHaveBeenCalledWith(
        "WORKSPACE$ERROR",
      ),
    );
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/other.ts"],
    ).toBeUndefined();
    expect(
      screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD"),
    ).toBeInTheDocument();
  });

  it("does not leave partial pending edits when a later baseline fails", async () => {
    const user = userEvent.setup();
    fetchFileContentMock.mockImplementation((selected: string) =>
      selected === "src/broken.ts"
        ? Promise.reject(new Error("read failed"))
        : Promise.resolve(TEXT_FILE.data),
    );
    useWorkspaceEditorStore.getState().setSelectionMode(true);
    useWorkspaceEditorStore.getState().toggleSelectedPath("src/other.ts");
    useWorkspaceEditorStore.getState().toggleSelectedPath("src/broken.ts");

    render(
      <WorkspaceEditor
        path="src/main.ts"
        openPaths={["src/main.ts"]}
        onSelectPath={vi.fn()}
        onClosePath={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "WORKSPACE$AI_EDIT" }));
    await user.click(screen.getByText("WORKSPACE$AI_EDIT_SELECTED_FILES"));
    fireEvent.change(screen.getByPlaceholderText("SUGGESTIONS$WHAT_TO_BUILD"), {
      target: { value: "Improve these files" },
    });
    await user.click(screen.getByText("WORKSPACE$AI_SEND"));

    await waitFor(() =>
      expect(toastMocks.displayErrorToast).toHaveBeenCalledWith(
        "WORKSPACE$ERROR",
      ),
    );
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/other.ts"],
    ).toBeUndefined();
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/broken.ts"],
    ).toBeUndefined();
  });

  it("pauses autosave over an unacknowledged remote edit", () => {
    vi.useFakeTimers();
    try {
      const saveMutate = vi.fn().mockResolvedValue(undefined);
      useSaveWorkspaceFileMock.mockReturnValue({
        isPending: false,
        mutateAsync: saveMutate,
      });

      const { rerender } = render(<WorkspaceEditorPane path="src/main.ts" />);
      fireEvent.change(screen.getByTestId("mock-monaco"), {
        target: { value: "local edit" },
      });
      useWorkspaceEditorStore.getState().setAutosave(true);

      useWorkspaceFileContentMock.mockReturnValue({
        ...TEXT_FILE,
        data: { ...TEXT_FILE.data, text: "remote edit" },
      });
      rerender(<WorkspaceEditorPane path="src/main.ts" />);

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(saveMutate).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText("WORKSPACE$DISMISS"));
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(saveMutate).toHaveBeenCalledWith({
        path: "src/main.ts",
        content: "local edit",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves a dirty buffer before renaming the file", async () => {
    const user = userEvent.setup();
    const saveMutate = vi.fn().mockResolvedValue(undefined);
    const renameMutate = vi.fn().mockResolvedValue(undefined);
    const onSelectPath = vi.fn();
    useSaveWorkspaceFileMock.mockReturnValue({
      isPending: false,
      mutateAsync: saveMutate,
    });
    useWorkspaceFileMutationsMock.mockReturnValue({
      renamePath: { mutateAsync: renameMutate },
    });
    useWorkspaceEditorStore
      .getState()
      .initializeBuffer("src/main.ts", "saved text");
    useWorkspaceEditorStore
      .getState()
      .updateBufferValue("src/main.ts", "unsaved edit");
    useWorkspaceEditorStore
      .getState()
      .setPendingEdit("src/main.ts", "saved text", "AI");

    render(
      <WorkspaceEditor
        path="src/main.ts"
        openPaths={["src/main.ts"]}
        onSelectPath={onSelectPath}
        onClosePath={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "COMMON$MORE_OPTIONS" }),
    );
    await user.click(screen.getByText("WORKSPACE$RENAME"));
    fireEvent.change(screen.getByDisplayValue("src/main.ts"), {
      target: { value: "src/renamed.ts" },
    });
    await user.click(screen.getByRole("button", { name: "WORKSPACE$RENAME" }));

    await waitFor(() =>
      expect(saveMutate).toHaveBeenCalledWith({
        path: "src/main.ts",
        content: "unsaved edit",
      }),
    );
    expect(renameMutate).toHaveBeenCalledWith({
      from: "src/main.ts",
      to: "src/renamed.ts",
    });
    expect(onSelectPath).toHaveBeenCalledWith("src/renamed.ts");
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/renamed.ts"],
    ).toBeDefined();
    expect(
      useWorkspaceEditorStore.getState().pendingEdits["src/main.ts"],
    ).toBeUndefined();
  });

  it("keeps Monaco in LTR under an RTL page", async () => {
    render(<WorkspaceEditorPane path="src/main.ts" />);

    expect(
      await screen.findByTestId("workspace-editor-monaco"),
    ).toHaveAttribute("dir", "ltr");
  });

  it("marks the buffer dirty and saves the current text", async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    useSaveWorkspaceFileMock.mockReturnValue({
      isPending: false,
      mutateAsync,
    });
    render(<WorkspaceEditorPane path="src/main.ts" />);

    fireEvent.change(screen.getByTestId("mock-monaco"), {
      target: { value: "edited" },
    });

    const status = screen.getByTestId("workspace-editor-status");
    expect(status).toHaveTextContent("WORKSPACE$UNSAVED");

    await user.click(screen.getByTestId("workspace-editor-save-src/main.ts"));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        path: "src/main.ts",
        content: "edited",
      }),
    );
    await waitFor(() => expect(status).toHaveTextContent("WORKSPACE$SAVED"));
  });

  it("applies persisted word wrap, minimap, and font size preferences", () => {
    useWorkspaceEditorStore.setState({
      viewPreferences: { wordWrap: false, minimap: false, fontSize: 16 },
    });

    render(<WorkspaceEditorPane path="src/main.ts" />);

    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-word-wrap",
      "off",
    );
    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-minimap",
      "false",
    );
    expect(screen.getByTestId("mock-monaco")).toHaveAttribute(
      "data-font-size",
      "16",
    );
  });

  it("offers reload from disk when the file changed remotely", async () => {
    const user = userEvent.setup();
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/main.ts", "one");
    store.updateBufferValue("src/main.ts", "local edit");

    render(<WorkspaceEditorPane path="src/main.ts" />);

    expect(screen.getByText("WORKSPACE$FILE_CHANGED")).toBeInTheDocument();

    await user.click(screen.getByText("WORKSPACE$RELOAD"));

    expect(screen.getByTestId("mock-monaco")).toHaveValue("one\ntwo\nthree");
    expect(screen.getByTestId("workspace-editor-status")).toHaveTextContent(
      "WORKSPACE$SAVED",
    );
  });
});

describe("WorkspaceEditor settings", () => {
  it("updates word wrap, minimap, and font size from the settings popover", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceEditor
        path="src/main.ts"
        openPaths={["src/main.ts"]}
        onSelectPath={vi.fn()}
        onClosePath={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId("workspace-editor-settings-button"));
    await user.click(await screen.findByTestId("workspace-editor-word-wrap"));

    expect(useWorkspaceEditorStore.getState().viewPreferences.wordWrap).toBe(
      false,
    );
    expect(screen.getByTestId("workspace-editor-word-wrap")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(screen.getByTestId("workspace-editor-minimap"));
    expect(useWorkspaceEditorStore.getState().viewPreferences.minimap).toBe(
      false,
    );

    await user.click(screen.getByTestId("workspace-editor-font-size-increase"));
    expect(useWorkspaceEditorStore.getState().viewPreferences.fontSize).toBe(
      14,
    );
    expect(
      screen.getByTestId("workspace-editor-font-size-value"),
    ).toHaveTextContent("14");
  });
});
