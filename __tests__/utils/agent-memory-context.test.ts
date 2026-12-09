import { describe, expect, it } from "vitest";
import {
  buildAgentMemoryContext,
  buildAgentMemoryRevocation,
  extractAgentMemorySuggestions,
  stripAgentMemoryContext,
} from "#/utils/agent-memory-context";
import type { AgentMemoryEntry } from "#/types/agent-memory";

function memory(
  overrides: Partial<AgentMemoryEntry> & Pick<AgentMemoryEntry, "id">,
): AgentMemoryEntry {
  return {
    id: overrides.id,
    title: overrides.title ?? "",
    description: overrides.description ?? "",
    content: overrides.content ?? "",
    category: overrides.category ?? "note",
    scope: overrides.scope ?? "",
    enabled: overrides.enabled ?? true,
    source: overrides.source ?? "user",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
  };
}

describe("agent memory context", () => {
  it("returns no block when nothing is active", () => {
    const result = buildAgentMemoryContext({
      memories: [
        memory({ id: "disabled", content: "Use pnpm.", enabled: false }),
      ],
      revision: 3,
    });

    expect(result.text).toBe("");
    expect(result.includedIds).toEqual([]);
  });

  it("deduplicates content and prioritizes matching memories", () => {
    const result = buildAgentMemoryContext({
      memories: [
        memory({
          id: "permanent",
          content: "Always run tests before committing.",
          category: "permanent",
        }),
        memory({
          id: "project",
          content: "The frontend uses React and Tailwind.",
          category: "project",
          scope: "/workspace/frontend",
        }),
        memory({
          id: "duplicate",
          content: "always run tests before committing",
          category: "note",
        }),
      ],
      revision: 7,
      query: "Update the React Tailwind component",
      workingDir: "/workspace/frontend",
    });

    expect(result.text).toContain('<AGENT_MEMORY_CONTEXT revision="7">');
    expect(result.text).toContain("Always run tests before committing.");
    expect(result.text).toContain("The frontend uses React and Tailwind.");
    expect(result.includedIds).toEqual(["permanent", "project"]);
    expect(result.text.match(/run tests before committing/gi)).toHaveLength(1);
  });

  it("keeps permanent rules when the context budget is tight", () => {
    const memories = Array.from({ length: 100 }, (_, index) =>
      memory({
        id: `note-${index}`,
        title: `Note ${index}`,
        content: `A long note body number ${index} that takes space.`,
        category: index === 99 ? "permanent" : "note",
      }),
    );

    const result = buildAgentMemoryContext({
      memories,
      revision: 1,
      maxChars: 5000,
    });

    expect(result.text.length).toBeLessThanOrEqual(5000);
    expect(result.includedIds).toContain("note-99");
  });

  it("builds a revocation block without any memory content", () => {
    const text = buildAgentMemoryRevocation(9);
    expect(text).toContain('revision="9" status="revoked"');
    expect(text).toContain("Ignore every earlier AGENT_MEMORY_CONTEXT");
  });

  it("strips the private memory block from visible messages", () => {
    const context = buildAgentMemoryContext({
      memories: [memory({ id: "one", content: "Use pnpm." })],
      revision: 1,
    }).text;

    expect(stripAgentMemoryContext(`Please fix the build.\n\n${context}`)).toBe(
      "Please fix the build.",
    );
  });

  it("parses a proposal and removes it from the visible reply", () => {
    const reply = `I can remember that.

[[AGENT_MEMORY_SUGGESTION]]
{"title":"Package manager","category":"preference","content":"Always use pnpm."}
[[/AGENT_MEMORY_SUGGESTION]]`;

    const result = extractAgentMemorySuggestions(reply);

    expect(result.text).toBe("I can remember that.");
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      title: "Package manager",
      category: "preference",
      content: "Always use pnpm.",
    });
  });

  it("ignores malformed proposals", () => {
    const result = extractAgentMemorySuggestions(
      "[[AGENT_MEMORY_SUGGESTION]]not json[[/AGENT_MEMORY_SUGGESTION]]",
    );
    expect(result.suggestions).toEqual([]);
  });
});
