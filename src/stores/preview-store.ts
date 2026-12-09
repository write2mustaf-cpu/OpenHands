import { create } from "zustand";

const STORAGE_KEY = "preview-store";

interface PreviewStoreState {
  openByConversation: Record<string, boolean>;
}

interface PreviewStoreActions {
  setOpen: (conversationId: string, open: boolean) => void;
  toggle: (conversationId: string) => void;
  close: (conversationId: string) => void;
}

function readStoredOpenState(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      state?: { openByConversation?: Record<string, boolean> };
    };
    return parsed.state?.openByConversation ?? {};
  } catch {
    return {};
  }
}

function writeStoredOpenState(openByConversation: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { openByConversation }, version: 0 }),
    );
  } catch {
    // Storage can be unavailable in private browsing; in-memory state still works.
  }
}

export const usePreviewStore = create<
  PreviewStoreState & PreviewStoreActions
>()((set) => ({
  openByConversation: readStoredOpenState(),
  setOpen: (conversationId, open) =>
    set((state) => {
      const next = { ...state.openByConversation, [conversationId]: open };
      writeStoredOpenState(next);
      return { openByConversation: next };
    }),
  toggle: (conversationId) =>
    set((state) => {
      const next = {
        ...state.openByConversation,
        [conversationId]: !state.openByConversation[conversationId],
      };
      writeStoredOpenState(next);
      return { openByConversation: next };
    }),
  close: (conversationId) =>
    set((state) => {
      const next = { ...state.openByConversation, [conversationId]: false };
      writeStoredOpenState(next);
      return { openByConversation: next };
    }),
}));
