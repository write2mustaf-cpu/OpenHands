import { create } from "zustand";
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import {
  AGENT_MEMORY_LIMITS,
  type AgentMemoryCategory,
  type AgentMemoryConversationState,
  type AgentMemoryEntry,
  type AgentMemorySettings,
  type AgentMemorySnapshot,
  type AgentMemorySuggestion,
} from "#/types/agent-memory";
import { normalizeMemoryContent } from "#/utils/agent-memory-context";

export const AGENT_MEMORY_STORAGE_KEY = "openhands-agent-memory";
export const AGENT_MEMORY_SNAPSHOT_KEY = "openhands-agent-memory-snapshot";
export const AGENT_MEMORY_MAX_CONVERSATIONS = 200;
export const AGENT_MEMORY_MAX_HANDLED_SUGGESTIONS = 200;

const memoryStorage = new Map<string, string>();
const fallbackStorage: StateStorage = {
  getItem: (name) => memoryStorage.get(name) ?? null,
  setItem: (name, value) => {
    memoryStorage.set(name, value);
  },
  removeItem: (name) => {
    memoryStorage.delete(name);
  },
};

function createSafeStorage(): StateStorage {
  let base: StateStorage = fallbackStorage;
  if (typeof window !== "undefined") {
    try {
      base = window.localStorage;
    } catch {
      base = fallbackStorage;
    }
  }
  return {
    getItem: (name) => {
      try {
        return base.getItem(name);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        base.setItem(name, value);
      } catch {
        /* quota or privacy mode: the in-memory store still works */
      }
    },
    removeItem: (name) => {
      try {
        base.removeItem(name);
      } catch {
        /* storage unavailable */
      }
    },
  };
}

export interface AgentMemoryState {
  memories: AgentMemoryEntry[];
  suggestions: AgentMemorySuggestion[];
  handledSuggestionKeys: string[];
  settings: AgentMemorySettings;
  revision: number;
  lastSavedAt: string | null;
  lastSavedRevision: number;
  conversationRevisions: Record<string, AgentMemoryConversationState>;
}

export interface AddAgentMemoryInput {
  title?: string;
  description?: string;
  content: string;
  category?: AgentMemoryCategory;
  scope?: string;
  enabled?: boolean;
  source?: "user" | "agent";
}

export interface AgentMemoryActions {
  addMemory: (input: AddAgentMemoryInput) => string;
  updateMemory: (
    id: string,
    patch: Partial<Omit<AgentMemoryEntry, "id" | "createdAt">>,
  ) => void;
  deleteMemory: (id: string) => void;
  toggleMemory: (id: string, enabled?: boolean) => void;
  duplicateMemory: (id: string) => string | null;
  clearAllMemories: () => void;
  setEnabled: (enabled: boolean) => void;
  setAutoSave: (autoSave: boolean) => void;
  saveNow: () => boolean;
  markConversationSynced: (conversationId: string, revision: number) => void;
  getConversationRevision: (conversationId: string) => number | null;
  migrateConversationMemoryState: (
    fromConversationId: string,
    toConversationId: string,
  ) => void;
  registerSuggestion: (suggestion: AgentMemorySuggestion) => void;
  acceptSuggestion: (
    key: string,
  ) => "saved" | "updated" | "missing" | "already-handled";
  dismissSuggestion: (key: string) => void;
  isSuggestionHandled: (key: string) => boolean;
}

export type AgentMemoryStore = AgentMemoryState & AgentMemoryActions;

export const AGENT_MEMORY_INITIAL_STATE: AgentMemoryState = {
  memories: [],
  suggestions: [],
  handledSuggestionKeys: [],
  settings: { enabled: true, autoSave: true },
  revision: 0,
  lastSavedAt: null,
  lastSavedRevision: 0,
  conversationRevisions: {},
};

const generateId = (): string =>
  `mem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function now(): string {
  return new Date().toISOString();
}

function clip(value: string, max: number): string {
  return value.slice(0, max);
}

function pruneConversationRevisions(
  revisions: Record<string, AgentMemoryConversationState>,
): Record<string, AgentMemoryConversationState> {
  const entries = Object.entries(revisions);
  if (entries.length <= AGENT_MEMORY_MAX_CONVERSATIONS) return revisions;
  entries.sort((a, b) => Date.parse(a[1].syncedAt) - Date.parse(b[1].syncedAt));
  return Object.fromEntries(entries.slice(-AGENT_MEMORY_MAX_CONVERSATIONS));
}

function pruneHandledSuggestions(keys: string[]): string[] {
  return keys.slice(-AGENT_MEMORY_MAX_HANDLED_SUGGESTIONS);
}

function findDuplicate(
  memories: AgentMemoryEntry[],
  content: string,
  excludeId?: string,
): AgentMemoryEntry | undefined {
  const normalized = normalizeMemoryContent(content);
  if (!normalized) return undefined;
  return memories.find(
    (memory) =>
      memory.id !== excludeId &&
      normalizeMemoryContent(memory.content) === normalized,
  );
}

function persistSnapshot(state: AgentMemoryState): boolean {
  if (typeof window === "undefined") return false;
  try {
    const snapshot: AgentMemorySnapshot = {
      version: 1,
      savedAt: now(),
      memories: state.memories,
      suggestions: state.suggestions,
      handledSuggestionKeys: state.handledSuggestionKeys,
      settings: state.settings,
      revision: state.revision,
      conversationRevisions: state.conversationRevisions,
    };
    window.localStorage.setItem(
      AGENT_MEMORY_SNAPSHOT_KEY,
      JSON.stringify(snapshot),
    );
    return true;
  } catch {
    return false;
  }
}

export const useAgentMemoryStore = create<AgentMemoryStore>()(
  persist(
    (set, get) => ({
      ...AGENT_MEMORY_INITIAL_STATE,

      addMemory: (input) => {
        const content = clip(input.content.trim(), AGENT_MEMORY_LIMITS.content);
        const existing = findDuplicate(get().memories, content);
        if (existing) {
          set((state) => ({
            memories: state.memories.map((memory) =>
              memory.id === existing.id
                ? {
                    ...memory,
                    title: clip(
                      input.title?.trim() || memory.title,
                      AGENT_MEMORY_LIMITS.title,
                    ),
                    description: clip(
                      input.description?.trim() || memory.description,
                      AGENT_MEMORY_LIMITS.description,
                    ),
                    category: input.category ?? memory.category,
                    scope: clip(
                      input.scope?.trim() ?? memory.scope,
                      AGENT_MEMORY_LIMITS.scope,
                    ),
                    enabled: input.enabled ?? memory.enabled,
                    source: input.source ?? memory.source,
                    updatedAt: now(),
                  }
                : memory,
            ),
            revision: state.revision + 1,
          }));
          return existing.id;
        }

        const timestamp = now();
        const memory: AgentMemoryEntry = {
          id: generateId(),
          title: clip(input.title?.trim() ?? "", AGENT_MEMORY_LIMITS.title),
          description: clip(
            input.description?.trim() ?? "",
            AGENT_MEMORY_LIMITS.description,
          ),
          content,
          category: input.category ?? "note",
          scope: clip(input.scope?.trim() ?? "", AGENT_MEMORY_LIMITS.scope),
          enabled: input.enabled ?? true,
          source: input.source ?? "user",
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        set((state) => ({
          memories: [memory, ...state.memories],
          revision: state.revision + 1,
        }));
        return memory.id;
      },

      updateMemory: (id, patch) => {
        set((state) => ({
          memories: state.memories.map((memory) =>
            memory.id === id
              ? {
                  ...memory,
                  ...patch,
                  title:
                    patch.title !== undefined
                      ? clip(patch.title.trim(), AGENT_MEMORY_LIMITS.title)
                      : memory.title,
                  description:
                    patch.description !== undefined
                      ? clip(
                          patch.description.trim(),
                          AGENT_MEMORY_LIMITS.description,
                        )
                      : memory.description,
                  content:
                    patch.content !== undefined
                      ? clip(patch.content.trim(), AGENT_MEMORY_LIMITS.content)
                      : memory.content,
                  scope:
                    patch.scope !== undefined
                      ? clip(patch.scope.trim(), AGENT_MEMORY_LIMITS.scope)
                      : memory.scope,
                  updatedAt: now(),
                }
              : memory,
          ),
          revision: state.revision + 1,
        }));
      },

      deleteMemory: (id) => {
        set((state) => ({
          memories: state.memories.filter((memory) => memory.id !== id),
          revision: state.revision + 1,
        }));
      },

      toggleMemory: (id, enabled) => {
        set((state) => ({
          memories: state.memories.map((memory) =>
            memory.id === id
              ? {
                  ...memory,
                  enabled: enabled ?? !memory.enabled,
                  updatedAt: now(),
                }
              : memory,
          ),
          revision: state.revision + 1,
        }));
      },

      duplicateMemory: (id) => {
        const source = get().memories.find((memory) => memory.id === id);
        if (!source) return null;
        const timestamp = now();
        const copy: AgentMemoryEntry = {
          ...source,
          id: generateId(),
          createdAt: timestamp,
          updatedAt: timestamp,
          source: "user",
        };
        set((state) => ({
          memories: [copy, ...state.memories],
          revision: state.revision + 1,
        }));
        return copy.id;
      },

      clearAllMemories: () => {
        set((state) => ({
          memories: [],
          suggestions: [],
          handledSuggestionKeys: [],
          revision: state.revision + 1,
        }));
      },

      setEnabled: (enabled) => {
        if (get().settings.enabled === enabled) return;
        set((state) => ({
          settings: { ...state.settings, enabled },
          revision: state.revision + 1,
        }));
      },

      setAutoSave: (autoSave) => {
        set((state) => ({
          settings: { ...state.settings, autoSave },
        }));
      },

      saveNow: () => {
        const state = get();
        const saved = persistSnapshot(state);
        set({
          lastSavedAt: saved ? now() : state.lastSavedAt,
          lastSavedRevision: saved ? state.revision : state.lastSavedRevision,
        });
        return saved;
      },

      markConversationSynced: (conversationId, revision) => {
        set((state) => ({
          conversationRevisions: pruneConversationRevisions({
            ...state.conversationRevisions,
            [conversationId]: { revision, syncedAt: now() },
          }),
        }));
      },

      getConversationRevision: (conversationId) => {
        const entry = get().conversationRevisions[conversationId];
        return entry ? entry.revision : null;
      },

      migrateConversationMemoryState: (
        fromConversationId,
        toConversationId,
      ) => {
        set((state) => {
          const from = state.conversationRevisions[fromConversationId];
          if (!from) return state;
          const { [fromConversationId]: _removed, ...rest } =
            state.conversationRevisions;
          return {
            conversationRevisions: pruneConversationRevisions({
              ...rest,
              [toConversationId]: from,
            }),
          };
        });
      },

      registerSuggestion: (suggestion) => {
        set((state) => {
          if (state.handledSuggestionKeys.includes(suggestion.key))
            return state;
          if (state.suggestions.some((entry) => entry.key === suggestion.key)) {
            return state;
          }
          const alreadyKnown =
            Boolean(findDuplicate(state.memories, suggestion.content)) ||
            state.suggestions.some(
              (entry) =>
                normalizeMemoryContent(entry.content) ===
                normalizeMemoryContent(suggestion.content),
            );
          if (alreadyKnown) {
            return {
              handledSuggestionKeys: pruneHandledSuggestions([
                ...state.handledSuggestionKeys,
                suggestion.key,
              ]),
            };
          }
          return {
            suggestions: [suggestion, ...state.suggestions],
          };
        });
      },

      acceptSuggestion: (key) => {
        const state = get();
        if (state.handledSuggestionKeys.includes(key)) {
          return "already-handled";
        }
        const suggestion = state.suggestions.find((entry) => entry.key === key);
        if (!suggestion) return "missing";
        const existing = findDuplicate(state.memories, suggestion.content);
        const id = get().addMemory({
          title: suggestion.title,
          description: suggestion.description,
          content: suggestion.content,
          category: suggestion.category,
          scope: suggestion.scope,
          source: "agent",
        });
        set((current) => ({
          suggestions: current.suggestions.filter((entry) => entry.key !== key),
          handledSuggestionKeys: pruneHandledSuggestions([
            ...current.handledSuggestionKeys,
            key,
          ]),
        }));
        return existing ? "updated" : id ? "saved" : "missing";
      },

      dismissSuggestion: (key) => {
        set((state) => ({
          suggestions: state.suggestions.filter((entry) => entry.key !== key),
          handledSuggestionKeys: pruneHandledSuggestions([
            ...state.handledSuggestionKeys,
            key,
          ]),
        }));
      },

      isSuggestionHandled: (key) => get().handledSuggestionKeys.includes(key),
    }),
    {
      name: AGENT_MEMORY_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(createSafeStorage),
      partialize: (state): AgentMemoryState => ({
        memories: state.memories,
        suggestions: state.suggestions,
        handledSuggestionKeys: state.handledSuggestionKeys,
        settings: state.settings,
        revision: state.revision,
        lastSavedAt: state.lastSavedAt,
        lastSavedRevision: state.lastSavedRevision,
        conversationRevisions: state.conversationRevisions,
      }),
      merge: (persisted, current) => {
        const stored = persisted as Partial<AgentMemoryState> | undefined;
        return {
          ...current,
          ...stored,
          memories: Array.isArray(stored?.memories)
            ? stored.memories
            : current.memories,
          suggestions: Array.isArray(stored?.suggestions)
            ? stored.suggestions
            : current.suggestions,
          handledSuggestionKeys: Array.isArray(stored?.handledSuggestionKeys)
            ? stored.handledSuggestionKeys
            : current.handledSuggestionKeys,
          conversationRevisions:
            stored?.conversationRevisions &&
            typeof stored.conversationRevisions === "object"
              ? stored.conversationRevisions
              : current.conversationRevisions,
          settings: {
            ...current.settings,
            ...(stored?.settings ?? {}),
          },
        };
      },
    },
  ),
);

// If the primary persisted store is missing (for example after a storage
// eviction), restore the last explicit snapshot instead of starting empty.
if (typeof window !== "undefined") {
  try {
    if (!window.localStorage.getItem(AGENT_MEMORY_STORAGE_KEY)) {
      const raw = window.localStorage.getItem(AGENT_MEMORY_SNAPSHOT_KEY);
      if (raw) {
        const snapshot = JSON.parse(raw) as AgentMemorySnapshot;
        if (snapshot?.version === 1) {
          useAgentMemoryStore.setState({
            memories: Array.isArray(snapshot.memories) ? snapshot.memories : [],
            suggestions: Array.isArray(snapshot.suggestions)
              ? snapshot.suggestions
              : [],
            handledSuggestionKeys: Array.isArray(snapshot.handledSuggestionKeys)
              ? snapshot.handledSuggestionKeys
              : [],
            settings: {
              ...AGENT_MEMORY_INITIAL_STATE.settings,
              ...(snapshot.settings ?? {}),
            },
            revision: snapshot.revision ?? 0,
            lastSavedAt: snapshot.savedAt ?? null,
            lastSavedRevision: snapshot.revision ?? 0,
            conversationRevisions:
              snapshot.conversationRevisions &&
              typeof snapshot.conversationRevisions === "object"
                ? snapshot.conversationRevisions
                : {},
          });
        }
      }
    }
  } catch {
    /* storage unavailable; the in-memory store remains usable */
  }
}

/** Test helper: reset all memory state without touching persisted storage keys. */
export function resetAgentMemoryStoreForTests(): void {
  useAgentMemoryStore.setState(AGENT_MEMORY_INITIAL_STATE);
}
