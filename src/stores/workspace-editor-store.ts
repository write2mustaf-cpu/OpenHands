import { create } from "zustand";

export interface EditorBuffer {
  value: string;
  savedValue: string;
  remoteValue: string;
}

export interface EditorSelection {
  text: string;
  startLine: number;
  endLine: number;
}

export interface PendingEdit {
  before: string;
  label: string;
  createdAt: number;
}

export interface EditorViewPreferences {
  wordWrap: boolean;
  minimap: boolean;
  fontSize: number;
}

export const EDITOR_FONT_SIZE_MIN = 11;
export const EDITOR_FONT_SIZE_MAX = 18;
export const DEFAULT_EDITOR_VIEW_PREFERENCES: EditorViewPreferences = {
  wordWrap: true,
  minimap: true,
  fontSize: 13,
};

interface WorkspaceEditorState {
  buffers: Record<string, EditorBuffer>;
  selections: Record<string, EditorSelection>;
  pendingEdits: Record<string, PendingEdit>;
  splitPath: string | null;
  autosave: boolean;
  viewPreferences: EditorViewPreferences;
  selectionMode: boolean;
  selectedPaths: string[];
  initializeBuffer: (path: string, value: string) => void;
  updateBufferValue: (path: string, value: string) => void;
  markBufferSaved: (path: string, value?: string) => void;
  removeBuffer: (path: string) => void;
  removePaths: (path: string) => void;
  renamePaths: (from: string, to: string) => void;
  setSelection: (path: string, selection: EditorSelection | null) => void;
  setPendingEdit: (path: string, before: string, label: string) => void;
  clearPendingEdit: (path: string) => void;
  clearAllPendingEdits: () => void;
  setSplitPath: (path: string | null) => void;
  setAutosave: (enabled: boolean) => void;
  setWordWrap: (enabled: boolean) => void;
  setMinimap: (enabled: boolean) => void;
  setFontSize: (size: number) => void;
  setSelectionMode: (enabled: boolean) => void;
  toggleSelectedPath: (path: string) => void;
  clearSelectedPaths: () => void;
}

const AUTOSAVE_STORAGE_KEY = "openhands.workspace-editor.autosave";

function readAutosavePreference(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.localStorage.getItem(AUTOSAVE_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

function writeAutosavePreference(enabled: boolean) {
  try {
    window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // localStorage can be unavailable in private/embedded contexts.
  }
}

export const EDITOR_VIEW_PREFERENCES_STORAGE_KEY =
  "openhands.workspace-editor.view";

export function clampEditorFontSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_EDITOR_VIEW_PREFERENCES.fontSize;
  return Math.min(
    EDITOR_FONT_SIZE_MAX,
    Math.max(EDITOR_FONT_SIZE_MIN, Math.round(size)),
  );
}

function readViewPreferences(): EditorViewPreferences {
  try {
    if (typeof window === "undefined") {
      return DEFAULT_EDITOR_VIEW_PREFERENCES;
    }
    const raw = window.localStorage.getItem(
      EDITOR_VIEW_PREFERENCES_STORAGE_KEY,
    );
    if (!raw) return DEFAULT_EDITOR_VIEW_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<EditorViewPreferences>;
    return {
      wordWrap:
        typeof parsed.wordWrap === "boolean"
          ? parsed.wordWrap
          : DEFAULT_EDITOR_VIEW_PREFERENCES.wordWrap,
      minimap:
        typeof parsed.minimap === "boolean"
          ? parsed.minimap
          : DEFAULT_EDITOR_VIEW_PREFERENCES.minimap,
      fontSize: clampEditorFontSize(
        typeof parsed.fontSize === "number"
          ? parsed.fontSize
          : DEFAULT_EDITOR_VIEW_PREFERENCES.fontSize,
      ),
    };
  } catch {
    return DEFAULT_EDITOR_VIEW_PREFERENCES;
  }
}

function writeViewPreferences(preferences: EditorViewPreferences): void {
  try {
    window.localStorage.setItem(
      EDITOR_VIEW_PREFERENCES_STORAGE_KEY,
      JSON.stringify(preferences),
    );
  } catch {
    // localStorage can be unavailable in private/embedded contexts.
  }
}

export function isBufferDirty(buffer: EditorBuffer | undefined): boolean {
  return !!buffer && buffer.value !== buffer.savedValue;
}

export const useWorkspaceEditorStore = create<WorkspaceEditorState>((set) => ({
  buffers: {},
  selections: {},
  pendingEdits: {},
  splitPath: null,
  autosave: readAutosavePreference(),
  viewPreferences: readViewPreferences(),
  selectionMode: false,
  selectedPaths: [],

  initializeBuffer: (path, value) =>
    set((state) => {
      const existing = state.buffers[path];
      if (!existing) {
        return {
          buffers: {
            ...state.buffers,
            [path]: { value, savedValue: value, remoteValue: value },
          },
        };
      }
      // A clean buffer follows the runtime (agent edits, refresh). A dirty
      // buffer is the user's work and is never overwritten. When a refetch
      // confirms our own save, move the baseline so it does not look like an
      // external conflict.
      if (existing.value !== existing.savedValue) {
        if (value !== existing.savedValue) return state;
        return {
          buffers: {
            ...state.buffers,
            [path]: { ...existing, remoteValue: value },
          },
        };
      }
      if (existing.savedValue === value) {
        if (existing.remoteValue === value) return state;
        return {
          buffers: {
            ...state.buffers,
            [path]: { ...existing, remoteValue: value },
          },
        };
      }
      return {
        buffers: {
          ...state.buffers,
          [path]: { value, savedValue: value, remoteValue: value },
        },
      };
    }),

  updateBufferValue: (path, value) =>
    set((state) => {
      const existing = state.buffers[path] ?? {
        value,
        savedValue: value,
        remoteValue: value,
      };
      if (existing.value === value) return state;
      return {
        buffers: { ...state.buffers, [path]: { ...existing, value } },
      };
    }),

  markBufferSaved: (path, value) =>
    set((state) => {
      const existing = state.buffers[path];
      if (!existing) return state;
      const savedValue = value ?? existing.value;
      return {
        buffers: {
          ...state.buffers,
          [path]: {
            value: existing.value,
            savedValue,
            remoteValue: existing.remoteValue,
          },
        },
      };
    }),

  removeBuffer: (path) =>
    set((state) => {
      const { [path]: _buffer, ...buffers } = state.buffers;
      const { [path]: _selection, ...selections } = state.selections;
      return { buffers, selections };
    }),

  removePaths: (path) =>
    set((state) => {
      const isWithin = (candidate: string) =>
        candidate === path || candidate.startsWith(`${path}/`);
      const keep = <T>(record: Record<string, T>) =>
        Object.fromEntries(
          Object.entries(record).filter(([key]) => !isWithin(key)),
        );
      return {
        buffers: keep(state.buffers),
        selections: keep(state.selections),
        pendingEdits: keep(state.pendingEdits),
        selectedPaths: state.selectedPaths.filter((item) => !isWithin(item)),
        splitPath:
          state.splitPath && isWithin(state.splitPath) ? null : state.splitPath,
      };
    }),

  renamePaths: (from, to) =>
    set((state) => {
      const mapPath = (candidate: string) =>
        candidate === from
          ? to
          : candidate.startsWith(`${from}/`)
            ? `${to}${candidate.slice(from.length)}`
            : candidate;
      const remap = <T>(record: Record<string, T>) =>
        Object.fromEntries(
          Object.entries(record).map(([key, value]) => [mapPath(key), value]),
        );
      return {
        buffers: remap(state.buffers),
        selections: remap(state.selections),
        pendingEdits: remap(state.pendingEdits),
        selectedPaths: state.selectedPaths.map(mapPath),
        splitPath: state.splitPath ? mapPath(state.splitPath) : null,
      };
    }),

  setSelection: (path, selection) =>
    set((state) => {
      if (selection === null) {
        const { [path]: _selection, ...selections } = state.selections;
        return { selections };
      }
      return { selections: { ...state.selections, [path]: selection } };
    }),

  setPendingEdit: (path, before, label) =>
    set((state) => ({
      pendingEdits: {
        ...state.pendingEdits,
        [path]: { before, label, createdAt: Date.now() },
      },
    })),

  clearPendingEdit: (path) =>
    set((state) => {
      const { [path]: _pending, ...pendingEdits } = state.pendingEdits;
      return { pendingEdits };
    }),

  clearAllPendingEdits: () => set({ pendingEdits: {} }),

  setSplitPath: (splitPath) => set({ splitPath }),

  setAutosave: (autosave) => {
    writeAutosavePreference(autosave);
    set({ autosave });
  },

  setWordWrap: (wordWrap) =>
    set((state) => {
      const viewPreferences = { ...state.viewPreferences, wordWrap };
      writeViewPreferences(viewPreferences);
      return { viewPreferences };
    }),

  setMinimap: (minimap) =>
    set((state) => {
      const viewPreferences = { ...state.viewPreferences, minimap };
      writeViewPreferences(viewPreferences);
      return { viewPreferences };
    }),

  setFontSize: (fontSize) =>
    set((state) => {
      const viewPreferences = {
        ...state.viewPreferences,
        fontSize: clampEditorFontSize(fontSize),
      };
      writeViewPreferences(viewPreferences);
      return { viewPreferences };
    }),

  setSelectionMode: (selectionMode) =>
    set(
      selectionMode ? { selectionMode } : { selectionMode, selectedPaths: [] },
    ),

  toggleSelectedPath: (path) =>
    set((state) => ({
      selectedPaths: state.selectedPaths.includes(path)
        ? state.selectedPaths.filter((item) => item !== path)
        : [...state.selectedPaths, path],
    })),

  clearSelectedPaths: () => set({ selectedPaths: [] }),
}));
