import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { ConversationCommandPermission } from "#/constants/conversation-commands";

export interface ConversationCommandLogEntry {
  id: string;
  commandId: string;
  source: "user" | "agent";
  permission: ConversationCommandPermission;
  at: number;
  args?: Record<string, unknown>;
}

interface ConversationCommandLogState {
  entries: ConversationCommandLogEntry[];
  record: (entry: ConversationCommandLogEntry) => void;
  remove: (id: string) => void;
  clear: () => void;
}

/** Enough history for the change log and the menu's recents without growing
 * localStorage without bound. */
const MAX_ENTRIES = 100;

export const useConversationCommandLogStore =
  create<ConversationCommandLogState>()(
    persist(
      (set) => ({
        entries: [],
        record: (entry) =>
          set((state) => ({
            entries: [...state.entries, entry].slice(-MAX_ENTRIES),
          })),
        remove: (id) =>
          set((state) => ({
            entries: state.entries.filter((entry) => entry.id !== id),
          })),
        clear: () => set({ entries: [] }),
      }),
      {
        name: "openhands-conversation-command-log",
        storage: createJSONStorage(() => localStorage),
      },
    ),
  );

/** Most recently used command ids, newest first, without duplicates. */
export function selectRecentCommandIds(
  entries: ConversationCommandLogEntry[],
  limit = 5,
): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const { commandId } = entries[index];
    if (seen.has(commandId)) continue;
    seen.add(commandId);
    ids.push(commandId);
    if (ids.length === limit) break;
  }
  return ids;
}

/** Entries that changed state, newest first. */
export function selectWriteEntries(
  entries: ConversationCommandLogEntry[],
): ConversationCommandLogEntry[] {
  return entries.filter((entry) => entry.permission !== "read").reverse();
}
