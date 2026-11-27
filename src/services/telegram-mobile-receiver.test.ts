import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { telegramMobileReceiver } from "./telegram-mobile-receiver";

const TOKEN = `123456789:${"A".repeat(35)}`;
const FUTURE = "2099-01-01T00:00:00.000Z";

const createConversation = vi.fn();
const sendMessage = vi.fn();
const batchGetAppConversations = vi.fn();
const searchConversations = vi.fn();
const getStartTask = vi.fn();
const answerAskUser = vi.fn();
const updateConversationTitle = vi.fn();
const listProfiles = vi.fn();
const searchEvents = vi.fn();
const executeCommand = vi.fn();
const gitChanges = vi.fn();
const gitDiff = vi.fn();
const downloadAsText = vi.fn();

vi.mock(
  "#/api/conversation-service/agent-server-conversation-service.api",
  () => ({
    default: {
      createConversation: (...args: unknown[]) => createConversation(...args),
      sendMessage: (...args: unknown[]) => sendMessage(...args),
      batchGetAppConversations: (...args: unknown[]) =>
        batchGetAppConversations(...args),
      searchConversations: (...args: unknown[]) => searchConversations(...args),
      getStartTask: (...args: unknown[]) => getStartTask(...args),
      answerAskUser: (...args: unknown[]) => answerAskUser(...args),
      updateConversationTitle: (...args: unknown[]) =>
        updateConversationTitle(...args),
    },
  }),
);

vi.mock("#/api/agent-profiles-service/agent-profiles-service.api", () => ({
  default: {
    listProfiles: (...args: unknown[]) => listProfiles(...args),
  },
}));

vi.mock("#/api/event-service/event-service.api", () => ({
  default: {
    searchEvents: (...args: unknown[]) => searchEvents(...args),
  },
}));

vi.mock("#/api/backend-registry/active-store", () => ({
  getActiveBackend: () => ({ backend: { kind: "local" } }),
  getEffectiveLocalBackend: () => ({
    id: "local",
    name: "Local",
    host: "http://127.0.0.1:1",
    apiKey: null,
    kind: "local",
  }),
}));

vi.mock("@openhands/typescript-client/workspace/remote-workspace", () => ({
  RemoteWorkspace: class {
    workingDir = "/tmp/workspace";
    executeCommand = (...args: unknown[]) => executeCommand(...args);
    gitChanges = (...args: unknown[]) => gitChanges(...args);
    gitDiff = (...args: unknown[]) => gitDiff(...args);
    downloadAsText = (...args: unknown[]) => downloadAsText(...args);
  },
}));

function jsonResponse(result: unknown, ok = true): Response {
  return new Response(JSON.stringify({ ok, result }), {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "application/json" },
  });
}

function abortablePending(signal?: AbortSignal): Promise<Response> {
  return new Promise((_, reject) => {
    signal?.addEventListener("abort", () => {
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

function makeConversation(id: string) {
  return {
    id,
    title: `Conversation ${id}`,
    execution_status: "idle",
    conversation_url: null,
    session_api_key: null,
    workspace: { working_dir: "/tmp/workspace" },
  };
}

function messageEvent(id: string, source: "user" | "agent", text: string) {
  return {
    id,
    kind: "MessageEvent",
    source,
    timestamp: FUTURE,
    llm_message: {
      role: source === "agent" ? "assistant" : "user",
      content: [{ type: "text", text }],
    },
  };
}

function askUserEvent() {
  return {
    id: "ask-1",
    kind: "ActionEvent",
    source: "agent",
    timestamp: FUTURE,
    tool_name: "ask_user",
    tool_call_id: "call-1",
    action: {
      kind: "AskUserAction",
      question: "Which framework should I use?",
      options: [
        { label: "React", consequence: "A component UI" },
        { label: "Vue", consequence: "A progressive UI" },
      ],
      recommended: 0,
    },
  };
}

function installFetch(updates: unknown[]) {
  let nextUpdate = 0;
  const sent: string[] = [];
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/getMe")) {
      return Promise.resolve(
        jsonResponse({ id: 1, username: "openhands_test_bot" }),
      );
    }
    if (url.includes("/deleteWebhook") || url.includes("/setMyCommands")) {
      return Promise.resolve(jsonResponse(true));
    }
    if (url.includes("/getUpdates")) {
      if (nextUpdate < updates.length) {
        const update = updates[nextUpdate];
        nextUpdate += 1;
        return Promise.resolve(jsonResponse([update]));
      }
      return abortablePending(init?.signal ?? undefined);
    }
    if (url.includes("/sendMessage")) {
      sent.push(new URL(url).searchParams.get("text") ?? "");
      return Promise.resolve(jsonResponse({ message_id: 1 }));
    }
    throw new Error(`Unexpected Telegram call: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, sent };
}

describe("telegramMobileReceiver", () => {
  beforeEach(() => {
    window.localStorage.clear();
    telegramMobileReceiver.clearToken();
    createConversation.mockReset();
    sendMessage.mockReset();
    batchGetAppConversations.mockReset();
    searchConversations.mockReset();
    getStartTask.mockReset();
    answerAskUser.mockReset();
    updateConversationTitle.mockReset();
    listProfiles.mockReset();
    searchEvents.mockReset();
    executeCommand.mockReset();
    gitChanges.mockReset();
    gitDiff.mockReset();
    downloadAsText.mockReset();

    listProfiles.mockResolvedValue({
      active_agent_profile_id: "profile-1",
      profiles: [
        {
          id: "profile-1",
          agent_kind: "openhands",
          llm_profile_ref: "default",
        },
      ],
    });
    createConversation.mockResolvedValue({
      id: "task-1",
      app_conversation_id: "conversation-1",
    });
    sendMessage.mockResolvedValue({ role: "user", content: [] });
    batchGetAppConversations.mockImplementation(([id]: string[]) =>
      Promise.resolve([makeConversation(id)]),
    );
    searchConversations.mockResolvedValue({ items: [], next_page_id: null });
    getStartTask.mockResolvedValue(null);
    answerAskUser.mockResolvedValue({ kind: "AskUserAnswerEvent" });
    updateConversationTitle.mockImplementation((id: string, title: string) =>
      Promise.resolve({ ...makeConversation(id), title }),
    );
    searchEvents.mockResolvedValue({ items: [], next_page_id: null });
    executeCommand.mockResolvedValue({
      stdout: "total 0\n-rw-r--r-- 1 user user 12 package.json",
      stderr: "",
      exit_code: 0,
      timeout_occurred: false,
    });
    gitChanges.mockResolvedValue([{ path: "src/App.tsx", status: "UPDATED" }]);
    gitDiff.mockResolvedValue({
      diff: "diff --git a/src/App.tsx b/src/App.tsx",
    });
    downloadAsText.mockResolvedValue("export const answer = 42;");
  });

  afterEach(() => {
    telegramMobileReceiver.stop();
    vi.unstubAllGlobals();
  });

  it("rejects a malformed token without making a network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      telegramMobileReceiver.testToken("not-a-token"),
    ).rejects.toThrow("does not look like a Telegram bot token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries a rate-limited Telegram request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error_code: 429,
            description: "Too Many Requests",
            parameters: { retry_after: 0 },
          }),
          { status: 429 },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 7,
          is_bot: true,
          first_name: "OpenHands",
          username: "openhands_bot",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const bot = await telegramMobileReceiver.testToken(TOKEN);

    expect(bot.username).toBe("openhands_bot");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("validates a token and exposes the bot identity", async () => {
    const { fetchMock } = installFetch([]);

    const bot = await telegramMobileReceiver.testToken(TOKEN);

    expect(bot.username).toBe("openhands_test_bot");
    expect(fetchMock.mock.calls[0][0]).toContain("/getMe");
  });

  it("creates one conversation and continues it for follow-up messages", async () => {
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build a landing page",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: {
          chat: { id: 42 },
          text: "Now add a contact form",
          from: { username: "tester" },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        "conversation-1",
        expect.objectContaining({
          role: "user",
          content: [{ type: "text", text: "Now add a contact form" }],
        }),
      );
    });

    expect(createConversation).toHaveBeenCalledTimes(1);
    expect(createConversation).toHaveBeenCalledWith(
      expect.objectContaining({ initialUserMsg: "Build a landing page" }),
    );
    expect(sent.some((entry) => entry.includes("Now add a contact form"))).toBe(
      false,
    );
    expect(telegramMobileReceiver.getStatus().conversationId).toBe(
      "conversation-1",
    );
    expect(telegramMobileReceiver.getStatus().received).toBe(2);
  });

  it("/new detaches the old conversation and starts a fresh one", async () => {
    installFetch([
      {
        update_id: 1,
        message: { chat: { id: 42 }, text: "/new" },
      },
      {
        update_id: 2,
        message: {
          chat: { id: 42 },
          text: "Create a game",
          from: { username: "tester" },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(createConversation).toHaveBeenCalledWith(
        expect.objectContaining({ initialUserMsg: "Create a game" }),
      );
    });
    expect(createConversation).toHaveBeenCalledTimes(1);
  });

  it("relays agent replies from the app to Telegram", async () => {
    let eventCall = 0;
    searchEvents.mockImplementation(() => {
      eventCall += 1;
      return Promise.resolve({
        items:
          eventCall === 1
            ? []
            : [messageEvent("agent-1", "agent", "The app is ready.")],
        next_page_id: null,
      });
    });
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(sent.some((entry) => entry.includes("🤖"))).toBe(true);
    });
    expect(sent.some((entry) => entry.includes("The app is ready."))).toBe(
      true,
    );
  });

  it("renders ask-user questions as answer buttons", async () => {
    let eventCall = 0;
    searchEvents.mockImplementation(() => {
      eventCall += 1;
      return Promise.resolve({
        items: eventCall === 1 ? [] : [askUserEvent()],
        next_page_id: null,
      });
    });
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(
        sent.some((entry) => entry.includes("Which framework should I use?")),
      ).toBe(true);
    });
    expect(sent.some((entry) => entry.includes("React"))).toBe(true);
  });

  it("answers an ask-user question from a callback button", async () => {
    installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        callback_query: {
          id: "callback-1",
          data: "ask:ask-1:0",
          message: { chat: { id: 42 } },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(answerAskUser).toHaveBeenCalledWith(
        "conversation-1",
        "ask-1",
        { optionIndex: 0 },
        expect.any(Object),
      );
    });
  });

  it("continues the same conversation with /continue", async () => {
    installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: { chat: { id: 42 }, text: "/continue" },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        "conversation-1",
        expect.objectContaining({
          content: [
            {
              type: "text",
              text: "Continue from where you stopped. Do not repeat work that is already complete.",
            },
          ],
        }),
      );
    });
  });

  it("renames the attached conversation with /title", async () => {
    installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: { chat: { id: 42 }, text: "/title My App" },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(updateConversationTitle).toHaveBeenCalledWith(
        "conversation-1",
        "My App",
      );
    });
    expect(telegramMobileReceiver.getStatus().conversationTitle).toBe("My App");
  });

  it("lists workspace files with /ls", async () => {
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: { chat: { id: 42 }, text: "/ls src" },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(executeCommand).toHaveBeenCalledWith(
        "ls -la -- 'src'",
        undefined,
        60,
      );
    });
    expect(sent.some((entry) => entry.includes("package.json"))).toBe(true);
  });

  it("shows changed files and the diff", async () => {
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: { chat: { id: 42 }, text: "/git" },
      },
      {
        update_id: 3,
        message: { chat: { id: 42 }, text: "/diff" },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(sent.some((entry) => entry.includes("UPDATED src/App.tsx"))).toBe(
        true,
      );
    });
    await vi.waitFor(() => {
      expect(sent.some((entry) => entry.includes("diff --git"))).toBe(true);
    });
  });

  it("retries the last prompt with /retry", async () => {
    installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: { chat: { id: 42 }, text: "/retry" },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        "conversation-1",
        expect.objectContaining({
          content: [{ type: "text", text: "Build an app" }],
        }),
      );
    });
  });

  it("accepts Arabic command aliases", async () => {
    installFetch([
      {
        update_id: 1,
        message: { chat: { id: 42 }, text: "/جديد" },
      },
      {
        update_id: 2,
        message: {
          chat: { id: 42 },
          text: "أنشئ تطبيقاً",
          from: { username: "tester" },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(createConversation).toHaveBeenCalledWith(
        expect.objectContaining({ initialUserMsg: "أنشئ تطبيقاً" }),
      );
    });
  });

  it("lists changed files with download buttons", async () => {
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
      {
        update_id: 2,
        message: { chat: { id: 42 }, text: "/files" },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(gitChanges).toHaveBeenCalled();
      expect(sent.some((entry) => entry.includes("src/App.tsx"))).toBe(true);
    });
  });

  it("mirrors app-originated user messages and skips the bot's own echo", async () => {
    let eventCall = 0;
    searchEvents.mockImplementation(() => {
      eventCall += 1;
      return Promise.resolve({
        items:
          eventCall === 1
            ? []
            : [
                messageEvent("user-echo", "user", "Build an app"),
                messageEvent("user-app", "user", "Changed from the app"),
              ],
        next_page_id: null,
      });
    });
    const { sent } = installFetch([
      {
        update_id: 1,
        message: {
          chat: { id: 42 },
          text: "Build an app",
          from: { username: "tester" },
        },
      },
    ]);

    await telegramMobileReceiver.start(TOKEN);

    await vi.waitFor(() => {
      expect(sent.some((entry) => entry.includes("Changed from the app"))).toBe(
        true,
      );
    });
    expect(sent.some((entry) => entry.includes("👤 Build an app"))).toBe(false);
  });
});
