import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENT_MEMORY_SNAPSHOT_KEY,
  resetAgentMemoryStoreForTests,
  useAgentMemoryStore,
} from "#/stores/agent-memory-store";
import type { AgentMemorySuggestion } from "#/types/agent-memory";

const suggestion: AgentMemorySuggestion = {
  key: "mem-suggestion-1",
  title: "Use pnpm",
  description: "",
  content: "Always use pnpm instead of npm.",
  category: "preference",
  scope: "",
  createdAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  window.localStorage.clear();
  resetAgentMemoryStoreForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("agent memory store", () => {
  it("creates, updates, toggles, duplicates, and deletes a memory", () => {
    const store = useAgentMemoryStore.getState();
    const id = store.addMemory({
      title: "Package manager",
      content: "Always use pnpm.",
      category: "preference",
    });

    expect(useAgentMemoryStore.getState().memories).toHaveLength(1);
    expect(useAgentMemoryStore.getState().revision).toBe(1);

    useAgentMemoryStore
      .getState()
      .updateMemory(id, { content: "Always use pnpm, never npm." });
    expect(useAgentMemoryStore.getState().memories[0].content).toBe(
      "Always use pnpm, never npm.",
    );

    useAgentMemoryStore.getState().toggleMemory(id, false);
    expect(useAgentMemoryStore.getState().memories[0].enabled).toBe(false);

    const copyId = useAgentMemoryStore.getState().duplicateMemory(id);
    expect(copyId).not.toBeNull();
    expect(useAgentMemoryStore.getState().memories).toHaveLength(2);

    useAgentMemoryStore.getState().deleteMemory(id);
    expect(useAgentMemoryStore.getState().memories).toHaveLength(1);
    expect(useAgentMemoryStore.getState().memories[0].id).toBe(copyId);
  });

  it("updates an existing memory instead of storing duplicate content", () => {
    const firstId = useAgentMemoryStore.getState().addMemory({
      title: "Old title",
      content: "Always use pnpm.",
      category: "note",
    });
    const secondId = useAgentMemoryStore.getState().addMemory({
      title: "New title",
      content: "  always use   PNPM. ",
      category: "permanent",
    });

    const state = useAgentMemoryStore.getState();
    expect(secondId).toBe(firstId);
    expect(state.memories).toHaveLength(1);
    expect(state.memories[0].title).toBe("New title");
    expect(state.memories[0].category).toBe("permanent");
  });

  it("accepts a suggestion only after review and records the handled key", () => {
    const store = useAgentMemoryStore.getState();
    store.registerSuggestion(suggestion);
    expect(useAgentMemoryStore.getState().suggestions).toHaveLength(1);

    expect(
      useAgentMemoryStore.getState().acceptSuggestion(suggestion.key),
    ).toBe("saved");
    const state = useAgentMemoryStore.getState();
    expect(state.memories).toHaveLength(1);
    expect(state.suggestions).toHaveLength(0);
    expect(state.handledSuggestionKeys).toContain(suggestion.key);
    expect(state.isSuggestionHandled(suggestion.key)).toBe(true);
  });

  it("dismisses a suggestion without saving it", () => {
    useAgentMemoryStore.getState().registerSuggestion(suggestion);
    useAgentMemoryStore.getState().dismissSuggestion(suggestion.key);

    expect(useAgentMemoryStore.getState().memories).toHaveLength(0);
    expect(useAgentMemoryStore.getState().suggestions).toHaveLength(0);
    expect(
      useAgentMemoryStore.getState().isSuggestionHandled(suggestion.key),
    ).toBe(true);
  });

  it("writes a durable snapshot and moves a task marker to the real conversation", () => {
    useAgentMemoryStore.getState().addMemory({ content: "Use tabs." });
    useAgentMemoryStore.getState().markConversationSynced("task-1", 1);
    useAgentMemoryStore
      .getState()
      .migrateConversationMemoryState("task-1", "conversation-1");

    expect(
      useAgentMemoryStore.getState().getConversationRevision("task-1"),
    ).toBe(null);
    expect(
      useAgentMemoryStore.getState().getConversationRevision("conversation-1"),
    ).toBe(1);

    expect(useAgentMemoryStore.getState().saveNow()).toBe(true);
    const snapshot = JSON.parse(
      window.localStorage.getItem(AGENT_MEMORY_SNAPSHOT_KEY) ?? "{}",
    ) as { version: number; memories: unknown[] };
    expect(snapshot.version).toBe(1);
    expect(snapshot.memories).toHaveLength(1);
    expect(useAgentMemoryStore.getState().lastSavedRevision).toBe(1);
    expect(useAgentMemoryStore.getState().lastSavedAt).not.toBeNull();
  });

  it("caps oversized memory fields before persisting them", () => {
    const id = useAgentMemoryStore.getState().addMemory({
      title: "t".repeat(200),
      content: "c".repeat(5000),
      scope: "s".repeat(300),
    });
    const memory = useAgentMemoryStore
      .getState()
      .memories.find((entry) => entry.id === id);

    expect(memory?.title).toHaveLength(120);
    expect(memory?.content).toHaveLength(4000);
    expect(memory?.scope).toHaveLength(200);
  });

  it("hides a suggestion whose content is already saved", () => {
    useAgentMemoryStore.getState().addMemory({
      content: "Always use pnpm.",
    });
    useAgentMemoryStore.getState().registerSuggestion({
      ...suggestion,
      content: "always use PNPM",
    });

    expect(
      useAgentMemoryStore.getState().isSuggestionHandled(suggestion.key),
    ).toBe(true);
    expect(useAgentMemoryStore.getState().suggestions).toHaveLength(0);
  });

  it("keeps the revision unsaved when snapshot persistence fails", () => {
    useAgentMemoryStore.getState().addMemory({ content: "Use tabs." });
    const before = useAgentMemoryStore.getState().lastSavedRevision;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    expect(useAgentMemoryStore.getState().saveNow()).toBe(false);
    expect(useAgentMemoryStore.getState().lastSavedRevision).toBe(before);
    expect(useAgentMemoryStore.getState().lastSavedAt).toBeNull();
  });

  it("increments the revision when memory is disabled so live conversations refresh", () => {
    useAgentMemoryStore.getState().addMemory({ content: "Use tabs." });
    const before = useAgentMemoryStore.getState().revision;
    useAgentMemoryStore.getState().setEnabled(false);

    expect(useAgentMemoryStore.getState().settings.enabled).toBe(false);
    expect(useAgentMemoryStore.getState().revision).toBe(before + 1);
  });
});
