import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSendMessage } from "#/hooks/use-send-message";
import {
  resetAgentMemoryStoreForTests,
  useAgentMemoryStore,
} from "#/stores/agent-memory-store";
import {
  resetManagedSkillsStoreForTests,
  useManagedSkillsStore,
} from "#/stores/managed-skills-store";
import { createManagedSkillFromInput } from "#/utils/managed-skills";

const { useConversationWebSocketMock, useOptionalConversationIdMock } =
  vi.hoisted(() => ({
    useConversationWebSocketMock: vi.fn(),
    useOptionalConversationIdMock: vi.fn(),
  }));

vi.mock("#/contexts/conversation-websocket-context", () => ({
  useConversationWebSocket: () => useConversationWebSocketMock(),
}));

vi.mock("#/hooks/use-conversation-id", () => ({
  useOptionalConversationId: () => useOptionalConversationIdMock(),
}));

interface HookOptions {
  sendMessage?: ReturnType<typeof vi.fn> | null;
}

function renderSendMessageHook({
  sendMessage = vi.fn().mockResolvedValue({ queued: false }),
}: HookOptions = {}) {
  useOptionalConversationIdMock.mockReturnValue({
    conversationId: "conversation-1",
  });
  useConversationWebSocketMock.mockReturnValue(
    sendMessage
      ? {
          sendMessage,
        }
      : null,
  );

  return {
    ...renderHook(() => useSendMessage()),
    sendMessage,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  resetAgentMemoryStoreForTests();
  resetManagedSkillsStoreForTests();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("sending chat messages", () => {
  it("is a safe no-op outside a conversation provider", async () => {
    const { result } = renderSendMessageHook({
      sendMessage: null,
    });

    await expect(
      result.current.send({
        action: "message",
        args: { content: "Hello" },
      }),
    ).resolves.toEqual({ queued: false });
  });

  it("ignores events that are not user messages", async () => {
    const sendMessage = vi.fn();
    const { result } = renderSendMessageHook({ sendMessage });

    await expect(
      result.current.send({
        action: "change_agent_state",
        args: { content: "This is not a chat message" },
      }),
    ).resolves.toEqual({ queued: false });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["missing arguments", { action: "message" }],
    ["missing content", { action: "message", args: {} }],
    ["empty content", { action: "message", args: { content: "" } }],
  ])("ignores a message with %s", async (_description, event) => {
    const sendMessage = vi.fn();
    const { result } = renderSendMessageHook({ sendMessage });

    await expect(result.current.send(event)).resolves.toEqual({
      queued: false,
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("converts text chat input into a user WebSocket message", async () => {
    const sendMessage = vi.fn().mockResolvedValue({ queued: true });
    const { result } = renderSendMessageHook({ sendMessage });

    await expect(
      result.current.send({
        action: "message",
        args: {
          content: "Explain this code",
          file_urls: ["file:///workspace/example.ts"],
          timestamp: "2026-07-13T00:00:00.000Z",
        },
      }),
    ).resolves.toEqual({ queued: true });
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(sendMessage).toHaveBeenCalledWith({
      role: "user",
      content: [{ type: "text", text: "Explain this code" }],
    });
  });

  it("does not add an image block for an empty image list", async () => {
    const sendMessage = vi.fn().mockResolvedValue({ queued: false });
    const { result } = renderSendMessageHook({ sendMessage });

    await result.current.send({
      action: "message",
      args: { content: "No images", image_urls: [] },
    });

    expect(sendMessage).toHaveBeenCalledWith({
      role: "user",
      content: [{ type: "text", text: "No images" }],
    });
  });

  it("appends image URLs after the text content", async () => {
    const imageUrls = [
      "data:image/png;base64,first",
      "data:image/png;base64,second",
    ];
    const sendMessage = vi.fn().mockResolvedValue({ queued: false });
    const { result } = renderSendMessageHook({ sendMessage });

    await expect(
      result.current.send({
        action: "message",
        args: { content: "Compare these", image_urls: imageUrls },
      }),
    ).resolves.toEqual({ queued: false });
    expect(sendMessage).toHaveBeenCalledWith({
      role: "user",
      content: [
        { type: "text", text: "Compare these" },
        { type: "image", image_urls: imageUrls },
      ],
    });
  });

  it("uses the replacement WebSocket after the active conversation changes", async () => {
    const firstSendMessage = vi.fn().mockResolvedValue({ queued: false });
    const secondSendMessage = vi.fn().mockResolvedValue({ queued: true });
    const { result, rerender } = renderSendMessageHook({
      sendMessage: firstSendMessage,
    });

    await result.current.send({
      action: "message",
      args: { content: "First conversation" },
    });

    useOptionalConversationIdMock.mockReturnValue({
      conversationId: "conversation-2",
    });
    useConversationWebSocketMock.mockReturnValue({
      sendMessage: secondSendMessage,
    });
    rerender();

    await expect(
      result.current.send({
        action: "message",
        args: { content: "Second conversation" },
      }),
    ).resolves.toEqual({ queued: true });
    expect(firstSendMessage).toHaveBeenCalledOnce();
    expect(secondSendMessage).toHaveBeenCalledWith({
      role: "user",
      content: [{ type: "text", text: "Second conversation" }],
    });
  });

  it("adds active memory to every message and records the synced revision", async () => {
    const sendMessage = vi.fn().mockResolvedValue({ queued: false });
    const { result } = renderSendMessageHook({ sendMessage });

    useAgentMemoryStore.getState().addMemory({
      title: "Package manager",
      content: "Always use pnpm.",
      category: "preference",
    });
    const revision = useAgentMemoryStore.getState().revision;

    await result.current.send({
      action: "message",
      args: { content: "Fix the build" },
    });

    const firstText = sendMessage.mock.calls[0][0].content[0].text as string;
    expect(firstText).toContain("<AGENT_MEMORY_CONTEXT");
    expect(firstText).toContain("Always use pnpm.");
    expect(
      useAgentMemoryStore.getState().getConversationRevision("conversation-1"),
    ).toBe(revision);

    sendMessage.mockClear();
    await result.current.send({
      action: "message",
      args: { content: "Run the tests" },
    });
    const secondText = sendMessage.mock.calls[0][0].content[0].text as string;
    expect(secondText).toContain("Run the tests");
    expect(secondText).toContain("Always use pnpm.");
    expect(
      useAgentMemoryStore.getState().getConversationRevision("conversation-1"),
    ).toBe(revision);
  });

  it("records only the skills that were included in the prompt", async () => {
    const { result, sendMessage } = renderSendMessageHook();
    const included = createManagedSkillFromInput(
      { name: "Review", instructions: "Review the diff." },
      "included",
      "2026-01-01T00:00:00.000Z",
    );
    const empty = {
      ...createManagedSkillFromInput(
        { name: "Empty", instructions: "Placeholder" },
        "empty",
        "2026-01-01T00:00:00.000Z",
      ),
      instructions: "   ",
    };
    useManagedSkillsStore.setState({ skills: [included, empty] });

    await result.current.send({
      action: "message",
      args: { content: "Please review this change." },
    });

    expect(sendMessage).toHaveBeenCalledOnce();
    if (!sendMessage) throw new Error("sendMessage was not configured");
    const prompt = sendMessage.mock.calls[0][0].content[0].text;
    expect(prompt).toContain("Review the diff.");
    expect(prompt).not.toContain("Placeholder");
    expect(
      useManagedSkillsStore.getState().lastRunByConversation["conversation-1"]
        .skillIds,
    ).toEqual(["included"]);
  });

  it("creates and injects an auto skill when the request needs one", async () => {
    const { result, sendMessage } = renderSendMessageHook();

    await result.current.send({
      action: "message",
      args: { content: "أحتاج اختبارات شاملة لهذه الميزة" },
    });

    const skill = useManagedSkillsStore.getState().skills[0];
    expect(skill).toMatchObject({
      autoGenerated: true,
      source: "auto",
      enabled: true,
    });
    if (!sendMessage) throw new Error("sendMessage was not configured");
    const prompt = sendMessage.mock.calls[0][0].content[0].text as string;
    expect(prompt).toContain("ACTIVE_SKILLS_CONTEXT");
    expect(prompt).toContain("اختبارات شاملة");
    expect(
      useManagedSkillsStore.getState().lastRunByConversation["conversation-1"]
        .skillIds,
    ).toEqual([skill.id]);
  });

  it("enables a matching disabled skill for the conversation automatically", async () => {
    const { result, sendMessage } = renderSendMessageHook();
    const review = createManagedSkillFromInput(
      {
        name: "Review",
        instructions: "Review the diff carefully.",
        triggers: ["review"],
        enabled: false,
      },
      "review",
      "2026-01-01T00:00:00.000Z",
    );
    useManagedSkillsStore.setState({ skills: [review] });

    await result.current.send({
      action: "message",
      args: { content: "Please review this change" },
    });

    expect(
      useManagedSkillsStore.getState().conversationOverrides["conversation-1"]
        .enabled,
    ).toContain("review");
    if (!sendMessage) throw new Error("sendMessage was not configured");
    expect(sendMessage.mock.calls[0][0].content[0].text).toContain(
      "Review the diff carefully.",
    );
  });

  it("leaves skills untouched when auto skills are disabled", async () => {
    const { result, sendMessage } = renderSendMessageHook();
    useManagedSkillsStore.getState().setAutoConfig({ enabled: false });

    await result.current.send({
      action: "message",
      args: { content: "Run the tests" },
    });

    expect(useManagedSkillsStore.getState().skills).toEqual([]);
    if (!sendMessage) throw new Error("sendMessage was not configured");
    expect(sendMessage.mock.calls[0][0].content[0].text).not.toContain(
      "ACTIVE_SKILLS_CONTEXT",
    );
  });

  it("revokes skills once after they all become inactive", async () => {
    const sendMessage = vi.fn().mockResolvedValue({ queued: false });
    const { result } = renderSendMessageHook({ sendMessage });
    const skill = createManagedSkillFromInput(
      { name: "Review", instructions: "Review the diff." },
      "review",
      "2026-01-01T00:00:00.000Z",
    );
    useManagedSkillsStore.setState({ skills: [skill] });

    await result.current.send({
      action: "message",
      args: { content: "First" },
    });
    useManagedSkillsStore.getState().toggleSkill("review", false);
    sendMessage.mockClear();

    await result.current.send({
      action: "message",
      args: { content: "Second" },
    });
    expect(sendMessage.mock.calls[0][0].content[0].text).toContain(
      'revoked="true"',
    );
    expect(
      useManagedSkillsStore.getState().lastRunByConversation["conversation-1"],
    ).toBeUndefined();

    sendMessage.mockClear();
    await result.current.send({
      action: "message",
      args: { content: "Third" },
    });
    expect(sendMessage.mock.calls[0][0].content[0].text).not.toContain(
      "ACTIVE_SKILLS_CONTEXT",
    );
  });

  it("includes a skill forced on for this conversation even when globally disabled", async () => {
    const { result, sendMessage } = renderSendMessageHook();
    const forcedOn = createManagedSkillFromInput(
      {
        name: "Deploy",
        instructions: "Deploy carefully.",
        enabled: false,
      },
      "forced-on",
      "2026-01-01T00:00:00.000Z",
    );
    const forcedOff = createManagedSkillFromInput(
      {
        name: "Review",
        instructions: "Review carefully.",
        enabled: true,
      },
      "forced-off",
      "2026-01-01T00:00:00.000Z",
    );
    useManagedSkillsStore.setState({
      skills: [forcedOn, forcedOff],
      conversationOverrides: {
        "conversation-1": {
          enabled: ["forced-on"],
          disabled: ["forced-off"],
        },
      },
    });

    await result.current.send({
      action: "message",
      args: { content: "Ship the change." },
    });

    if (!sendMessage) throw new Error("sendMessage was not configured");
    const prompt = sendMessage.mock.calls[0][0].content[0].text;
    expect(prompt).toContain("Deploy carefully.");
    expect(prompt).not.toContain("Review carefully.");
    expect(
      useManagedSkillsStore.getState().lastRunByConversation["conversation-1"]
        .skillIds,
    ).toEqual(["forced-on"]);
  });

  it("replaces a stale memory block instead of stacking a second one", async () => {
    const sendMessage = vi.fn().mockResolvedValue({ queued: false });
    const { result } = renderSendMessageHook({ sendMessage });

    useAgentMemoryStore.getState().addMemory({
      title: "Package manager",
      content: "Always use pnpm.",
      category: "preference",
    });

    await result.current.send({
      action: "message",
      args: {
        content:
          'Retry this\n\n<AGENT_MEMORY_CONTEXT revision="0">old rule</AGENT_MEMORY_CONTEXT>',
      },
    });

    const text = sendMessage.mock.calls[0][0].content[0].text as string;
    expect(text.split("<AGENT_MEMORY_CONTEXT").length - 1).toBe(1);
    expect(text).not.toContain("old rule");
    expect(text).toContain("Always use pnpm.");
  });

  it("refreshes memory after an edit and revokes it when disabled", async () => {
    const sendMessage = vi.fn().mockResolvedValue({ queued: false });
    const { result } = renderSendMessageHook({ sendMessage });

    useAgentMemoryStore.getState().addMemory({ content: "Use pnpm." });
    await result.current.send({
      action: "message",
      args: { content: "First" },
    });

    useAgentMemoryStore.getState().addMemory({ content: "Use tabs." });
    sendMessage.mockClear();
    await result.current.send({
      action: "message",
      args: { content: "Second" },
    });
    const refreshed = sendMessage.mock.calls[0][0].content[0].text as string;
    expect(refreshed).toContain("Use pnpm.");
    expect(refreshed).toContain("Use tabs.");

    useAgentMemoryStore.getState().setEnabled(false);
    sendMessage.mockClear();
    await result.current.send({
      action: "message",
      args: { content: "Third" },
    });
    const revoked = sendMessage.mock.calls[0][0].content[0].text as string;
    expect(revoked).toContain('status="revoked"');
    expect(revoked).not.toContain("Use pnpm.");
  });

  it("propagates a WebSocket delivery failure", async () => {
    const deliveryError = new Error("WebSocket closed");
    const sendMessage = vi.fn().mockRejectedValue(deliveryError);
    const { result } = renderSendMessageHook({ sendMessage });

    await expect(
      result.current.send({
        action: "message",
        args: { content: "Please deliver this" },
      }),
    ).rejects.toBe(deliveryError);
  });
});
