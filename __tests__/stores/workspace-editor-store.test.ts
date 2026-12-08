import { beforeEach, describe, expect, it } from "vitest";

import {
  DEFAULT_EDITOR_VIEW_PREFERENCES,
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN,
  EDITOR_VIEW_PREFERENCES_STORAGE_KEY,
  clampEditorFontSize,
  isBufferDirty,
  useWorkspaceEditorStore,
} from "#/stores/workspace-editor-store";

describe("workspace editor buffers", () => {
  beforeEach(() => {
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
  });

  it("seeds a clean buffer with matching local and remote snapshots", () => {
    useWorkspaceEditorStore.getState().initializeBuffer("src/main.ts", "one");

    expect(useWorkspaceEditorStore.getState().buffers["src/main.ts"]).toEqual({
      value: "one",
      savedValue: "one",
      remoteValue: "one",
    });
    expect(
      isBufferDirty(useWorkspaceEditorStore.getState().buffers["src/main.ts"]),
    ).toBe(false);
  });

  it("keeps local edits and the divergence baseline when the remote changes", () => {
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/main.ts", "one");
    store.updateBufferValue("src/main.ts", "local edit");
    store.initializeBuffer("src/main.ts", "remote edit");

    const buffer = useWorkspaceEditorStore.getState().buffers["src/main.ts"];
    expect(buffer.value).toBe("local edit");
    expect(buffer.remoteValue).toBe("one");
    expect(isBufferDirty(buffer)).toBe(true);
  });

  it("keeps the last fetched remote snapshot after a save", () => {
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/main.ts", "one");
    store.updateBufferValue("src/main.ts", "two");
    store.markBufferSaved("src/main.ts", "two");

    expect(useWorkspaceEditorStore.getState().buffers["src/main.ts"]).toEqual({
      value: "two",
      savedValue: "two",
      remoteValue: "one",
    });
  });

  it("accepts a refetch of our own save without treating it as a conflict", () => {
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/main.ts", "one");
    store.updateBufferValue("src/main.ts", "two");
    store.markBufferSaved("src/main.ts", "two");
    store.updateBufferValue("src/main.ts", "three");
    store.initializeBuffer("src/main.ts", "two");

    expect(useWorkspaceEditorStore.getState().buffers["src/main.ts"]).toEqual({
      value: "three",
      savedValue: "two",
      remoteValue: "two",
    });
  });

  it("keeps the old baseline when an external edit arrives during a save", () => {
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/main.ts", "one");
    store.updateBufferValue("src/main.ts", "two");
    store.markBufferSaved("src/main.ts", "two");
    store.updateBufferValue("src/main.ts", "three");
    store.initializeBuffer("src/main.ts", "external");

    expect(useWorkspaceEditorStore.getState().buffers["src/main.ts"]).toEqual({
      value: "three",
      savedValue: "two",
      remoteValue: "one",
    });
  });
});

describe("workspace editor view preferences", () => {
  beforeEach(() => {
    localStorage.clear();
    useWorkspaceEditorStore.setState({
      viewPreferences: DEFAULT_EDITOR_VIEW_PREFERENCES,
    });
  });

  it("removes every buffer and pending edit under a deleted folder", () => {
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/lib/a.ts", "a");
    store.initializeBuffer("src/lib/nested/b.ts", "b");
    store.initializeBuffer("src/main.ts", "main");
    store.setPendingEdit("src/lib/a.ts", "before", "AI");
    store.toggleSelectedPath("src/lib/a.ts");
    store.setSplitPath("src/lib/nested/b.ts");

    store.removePaths("src/lib");

    const state = useWorkspaceEditorStore.getState();
    expect(Object.keys(state.buffers)).toEqual(["src/main.ts"]);
    expect(state.pendingEdits["src/lib/a.ts"]).toBeUndefined();
    expect(state.selectedPaths).toEqual([]);
    expect(state.splitPath).toBeNull();
  });

  it("moves buffers and pending edits when a folder is renamed", () => {
    const store = useWorkspaceEditorStore.getState();
    store.initializeBuffer("src/lib/a.ts", "a");
    store.initializeBuffer("src/main.ts", "main");
    store.setPendingEdit("src/lib/a.ts", "before", "AI");
    store.toggleSelectedPath("src/lib/a.ts");
    store.setSplitPath("src/lib/a.ts");

    store.renamePaths("src/lib", "src/utils");

    const state = useWorkspaceEditorStore.getState();
    expect(state.buffers["src/utils/a.ts"]?.value).toBe("a");
    expect(state.buffers["src/lib/a.ts"]).toBeUndefined();
    expect(state.buffers["src/main.ts"]?.value).toBe("main");
    expect(state.pendingEdits["src/utils/a.ts"]?.before).toBe("before");
    expect(state.selectedPaths).toEqual(["src/utils/a.ts"]);
    expect(state.splitPath).toBe("src/utils/a.ts");
  });

  it("clamps font sizes to the supported editor range", () => {
    expect(clampEditorFontSize(5)).toBe(EDITOR_FONT_SIZE_MIN);
    expect(clampEditorFontSize(99)).toBe(EDITOR_FONT_SIZE_MAX);
    expect(clampEditorFontSize(14.6)).toBe(15);
    expect(clampEditorFontSize(Number.NaN)).toBe(
      DEFAULT_EDITOR_VIEW_PREFERENCES.fontSize,
    );
  });

  it("updates word wrap, minimap, and font size together in storage", () => {
    const store = useWorkspaceEditorStore.getState();
    store.setWordWrap(false);
    store.setMinimap(false);
    store.setFontSize(16);

    expect(useWorkspaceEditorStore.getState().viewPreferences).toEqual({
      wordWrap: false,
      minimap: false,
      fontSize: 16,
    });
    expect(
      JSON.parse(
        localStorage.getItem(EDITOR_VIEW_PREFERENCES_STORAGE_KEY) as string,
      ),
    ).toEqual({ wordWrap: false, minimap: false, fontSize: 16 });
  });

  it("keeps the stored font size within bounds", () => {
    useWorkspaceEditorStore.getState().setFontSize(100);

    expect(useWorkspaceEditorStore.getState().viewPreferences.fontSize).toBe(
      EDITOR_FONT_SIZE_MAX,
    );
  });
});
