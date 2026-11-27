// @vitest-environment node
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { splitMarkdown } from "./messages.mjs";
import { createLogger } from "./redact.mjs";
import { startTelegramService } from "./service.mjs";

const SESSION_KEY = "test-session-key";
const TOKEN = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, { timeout = 5000, interval = 25 } = {}) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeout) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(
    `Timed out after ${timeout}ms${lastError ? `: ${lastError.message}` : ""}`,
  );
}

async function startFakeTelegram() {
  const calls = [];
  const updates = [];
  let waiter = null;
  let messageId = 100;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname.startsWith("/file/bot")) {
      res.writeHead(200, { "content-type": "application/octet-stream" });
      res.end("hello from telegram");
      return;
    }
    const method = url.pathname.split("/").filter(Boolean).pop() ?? "";
    const body = await readBody(req);
    calls.push({ method, body });

    if (method === "getMe") {
      json(res, 200, {
        ok: true,
        result: {
          id: 777,
          is_bot: true,
          first_name: "Canvas Bot",
          username: "canvas_test_bot",
          can_join_groups: true,
        },
      });
      return;
    }
    if (method === "getUpdates") {
      if (updates.length) {
        json(res, 200, { ok: true, result: [updates.shift()] });
        return;
      }
      const update = await new Promise((resolve) => {
        const resolveUpdate = (next) => {
          clearTimeout(timer);
          if (waiter === resolveUpdate) waiter = null;
          resolve(next);
        };
        const timer = setTimeout(() => {
          if (waiter === resolveUpdate) waiter = null;
          resolve(null);
        }, 250);
        waiter = resolveUpdate;
      });
      json(res, 200, { ok: true, result: update ? [update] : [] });
      return;
    }
    if (method === "sendMessage" || method === "sendDocument" || method === "sendPhoto") {
      messageId += 1;
      json(res, 200, {
        ok: true,
        result: { message_id: messageId, chat: { id: body.chat_id ?? 1 } },
      });
      return;
    }
    if (method === "getFile") {
      json(res, 200, {
        ok: true,
        result: { file_path: "documents/received.txt", file_size: 18 },
      });
      return;
    }
    if (
      method === "editMessageText" ||
      method === "answerCallbackQuery" ||
      method === "sendChatAction" ||
      method === "setMyCommands" ||
      method === "deleteWebhook"
    ) {
      json(res, 200, { ok: true, result: true });
      return;
    }
    json(res, 200, { ok: true, result: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}`,
    calls,
    pushUpdate(update) {
      if (waiter) {
        const resolve = waiter;
        waiter = null;
        resolve(update);
      } else {
        updates.push(update);
      }
    },
    callsOf(method) {
      return calls.filter((call) => call.method === method);
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

async function startFakeAgent() {
  const state = {
    status: "running",
    events: [],
    createdPayload: null,
    followUps: [],
    interrupts: 0,
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const body = await readBody(req);
    if (req.method === "GET" && url.pathname === "/api/settings") {
      json(res, 200, {
        agent_settings: {
          llm: { model: "test-model", api_key: "gAAAAAencrypted" },
          tools: [],
          agent_context: {},
        },
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/conversations") {
      state.createdPayload = body;
      json(res, 200, { id: "conv-test", execution_status: "running" });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/conversations/conv-test") {
      json(res, 200, { id: "conv-test", execution_status: state.status });
      return;
    }
    if (
      req.method === "GET" &&
      url.pathname === "/api/conversations/conv-test/events/search"
    ) {
      json(res, 200, { items: state.events });
      return;
    }
    if (
      req.method === "POST" &&
      url.pathname === "/api/conversations/conv-test/events"
    ) {
      state.followUps.push(body);
      json(res, 200, { ok: true });
      return;
    }
    if (
      req.method === "POST" &&
      url.pathname === "/api/conversations/conv-test/interrupt"
    ) {
      state.interrupts += 1;
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "GET" && url.pathname === "/server_info") {
      json(res, 200, { ok: true });
      return;
    }
    json(res, 404, { detail: "not found" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    state,
    url: `http://127.0.0.1:${server.address().port}`,
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

const cleanups = [];

afterEach(async () => {
  while (cleanups.length) {
    const cleanup = cleanups.pop();
    await cleanup().catch(() => {});
  }
});

async function createStack() {
  const stateDir = await mkdtemp(join(tmpdir(), "telegram-bot-test-"));
  const workspace = join(stateDir, "workspace");
  await mkdir(workspace, { recursive: true });
  const telegram = await startFakeTelegram();
  const agent = await startFakeAgent();
  const service = await startTelegramService({
    port: 0,
    host: "127.0.0.1",
    stateDir,
    agentServerUrl: agent.url,
    sessionApiKey: SESSION_KEY,
    secretKey: "unit-test-secret",
    defaultWorkspace: workspace,
    appUrl: "http://localhost:8000",
    apiBaseUrl: telegram.url,
    logger: createLogger({ level: "error" }),
    pollIntervalMs: 25,
    cardRefreshMs: 60,
  });
  const port = service.server.address().port;
  cleanups.push(async () => {
    await service.close();
    await telegram.close();
    await agent.close();
    await rm(stateDir, { recursive: true, force: true });
  });
  async function control(path, options = {}) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      ...options,
      headers: {
        "content-type": "application/json",
        "x-session-api-key": SESSION_KEY,
        ...(options.headers ?? {}),
      },
    });
    const text = await response.text();
    return {
      status: response.status,
      body: text ? JSON.parse(text) : null,
    };
  }
  return { stateDir, workspace, telegram, agent, service, port, control };
}

async function saveToken(control) {
  const result = await control("/api/telegram/token", {
    method: "POST",
    body: JSON.stringify({ token: TOKEN }),
  });
  expect(result.status).toBe(200);
  return result;
}

describe("splitMarkdown", () => {
  it("closes and reopens code fences across chunk boundaries", () => {
    const text = `intro\n\`\`\`js\n${"x".repeat(2400)}\n\`\`\`\noutro`;
    const chunks = splitMarkdown(text, 800);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect((chunk.match(/```/g) ?? []).length % 2).toBe(0);
    }
  });
});

describe("Telegram bot service", () => {
  it("requires the session key and keeps the bot token encrypted", async () => {
    const stack = await createStack();
    const unauthorized = await fetch(
      `http://127.0.0.1:${stack.port}/api/telegram/state`,
    );
    expect(unauthorized.status).toBe(401);

    const health = await fetch(`http://127.0.0.1:${stack.port}/health`);
    expect(health.status).toBe(200);

    await saveToken(stack.control);
    const state = await stack.control("/api/telegram/state");
    expect(state.status).toBe(200);
    expect(state.body.configured).toBe(true);
    expect(state.body.config.hasToken).toBe(true);
    expect(JSON.stringify(state.body)).not.toContain(TOKEN);

    const invalidWorkspace = await stack.control("/api/telegram/config", {
      method: "PUT",
      body: JSON.stringify({ defaultWorkspace: "relative/path" }),
    });
    expect(invalidWorkspace.status).toBe(400);
    expect(invalidWorkspace.body.error.code).toBe("invalid_workspace");

    const configFile = await readFile(
      join(stack.stateDir, "config.json"),
      "utf8",
    );
    expect(configFile).not.toContain(TOKEN);
    expect(configFile).toContain("token");
    expect(JSON.parse(configFile).token.data).toBeTruthy();
  });

  it("authorizes a paired user and runs a real task with a result file", async () => {
    const stack = await createStack();
    await saveToken(stack.control);
    await stack.control("/api/telegram/config", {
      method: "PUT",
      body: JSON.stringify({ adminUserIds: [42], allowedUserIds: [42] }),
    });

    const pairing = await stack.control("/api/telegram/pairing-code", {
      method: "POST",
      body: JSON.stringify({ role: "user", ttlMinutes: 5 }),
    });
    expect(pairing.status).toBe(200);
    stack.telegram.pushUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        from: { id: 99, is_bot: false, first_name: "Guest", language_code: "ar" },
        chat: { id: 99, type: "private" },
        text: `/pair ${pairing.body.code}`,
      },
    });
    await waitFor(() =>
      stack.telegram
        .callsOf("sendMessage")
        .some((call) => String(call.body.text).includes("تم الاقتران")),
    );

    stack.telegram.pushUpdate({
      update_id: 2,
      message: {
        message_id: 2,
        from: {
          id: 42,
          is_bot: false,
          first_name: "Admin",
          username: "admin",
          language_code: "ar",
        },
        chat: { id: 42, type: "private" },
        text: "/new أنشئ ملف hello.txt",
      },
    });

    const payload = await waitFor(() => stack.agent.state.createdPayload);
    expect(payload.secrets_encrypted).toBe(true);
    expect(payload.workspace.working_dir).toBe(stack.workspace);
    expect(payload.confirmation_policy.kind).toBe("NeverConfirm");
    expect(payload.initial_message.content[0].text).toContain("hello.txt");
    expect(payload.agent_settings.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["terminal", "file_editor"]),
    );

    await writeFile(join(stack.workspace, "hello.txt"), "hello world");
    await writeFile(join(stack.workspace, ".env"), "SECRET=should-not-leak");
    stack.agent.state.events.push(
      {
        id: "event-message",
        kind: "MessageEvent",
        source: "agent",
        timestamp: new Date().toISOString(),
        llm_message: {
          role: "assistant",
          content: [{ type: "text", text: "تم إنشاء الملف بنجاح." }],
        },
      },
      {
        id: "event-action",
        kind: "ActionEvent",
        source: "agent",
        timestamp: new Date().toISOString(),
        action: { kind: "FileEditorAction" },
        summary: "writing hello.txt",
        tool_call: { name: "file_editor", id: "call-1", arguments: "{}" },
        llm_response_id: "response-1",
        thought: [],
      },
    );
    stack.agent.state.status = "finished";

    await waitFor(() =>
      stack.telegram
        .callsOf("sendMessage")
        .some((call) => String(call.body.text).includes("تم إنشاء الملف")),
    );
    await waitFor(() => stack.telegram.callsOf("sendDocument").length > 0);
    const state = await waitFor(async () => {
      const response = await stack.control("/api/telegram/state");
      return response.body.tasks?.[0]?.status === "completed"
        ? response.body
        : null;
    });
    expect(state.tasks[0].conversationId).toBe("conv-test");
    expect(state.stats.tasksCompleted).toBeGreaterThanOrEqual(1);
    expect(state.tasks[0].files).toContain("hello.txt");
    expect(state.tasks[0].files).not.toContain(".env");
  });

  it("keeps a follow-up in the same workspace without replaying history", async () => {
    const stack = await createStack();
    await saveToken(stack.control);
    await stack.control("/api/telegram/config", {
      method: "PUT",
      body: JSON.stringify({ adminUserIds: [42] }),
    });

    stack.telegram.pushUpdate({
      update_id: 10,
      message: {
        message_id: 10,
        from: { id: 42, is_bot: false, first_name: "Admin", language_code: "en" },
        chat: { id: 42, type: "private" },
        text: "first task",
      },
    });
    const first = await waitFor(async () => {
      const state = await stack.control("/api/telegram/state");
      return state.body.tasks.find((task) => task.conversationId);
    });

    stack.agent.state.events.push({
      id: "event-first-answer",
      kind: "MessageEvent",
      source: "agent",
      timestamp: new Date().toISOString(),
      llm_message: {
        role: "assistant",
        content: [{ type: "text", text: "first answer" }],
      },
    });
    stack.telegram.pushUpdate({
      update_id: 11,
      message: {
        message_id: 11,
        from: { id: 42, is_bot: false, first_name: "Admin", language_code: "en" },
        chat: { id: 42, type: "private" },
        text: "second task",
      },
    });

    const followUp = await waitFor(async () => {
      const state = await stack.control("/api/telegram/state");
      return state.body.tasks.find((task) => task.prompt.includes("second task"));
    });
    expect(followUp.workspace).toBe(first.workspace);

    stack.agent.state.status = "finished";
    await waitFor(async () => {
      const state = await stack.control("/api/telegram/state");
      const task = state.body.tasks.find(
        (entry) => entry.prompt.includes("second task"),
      );
      return task?.status === "completed";
    });

    expect(stack.agent.state.followUps).toHaveLength(1);
    const firstAnswerSends = stack.telegram
      .callsOf("sendMessage")
      .filter((call) => String(call.body.text ?? "").includes("first answer"));
    expect(firstAnswerSends).toHaveLength(1);
  });

  it("cancels a running task and interrupts the conversation", async () => {
    const stack = await createStack();
    await saveToken(stack.control);
    await stack.control("/api/telegram/config", {
      method: "PUT",
      body: JSON.stringify({ adminUserIds: [42] }),
    });
    stack.telegram.pushUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        from: { id: 42, is_bot: false, first_name: "Admin", language_code: "en" },
        chat: { id: 42, type: "private" },
        text: "/new long running task",
      },
    });
    await waitFor(() => stack.agent.state.createdPayload);
    const state = await stack.control("/api/telegram/state");
    const task = state.body.tasks[0];
    const cancelled = await stack.control(
      `/api/telegram/tasks/${encodeURIComponent(task.id)}/cancel`,
      { method: "POST", body: "{}" },
    );
    expect(cancelled.status).toBe(200);
    await waitFor(() => stack.agent.state.interrupts > 0);
    const after = await waitFor(async () => {
      const response = await stack.control("/api/telegram/state");
      return response.body.tasks?.[0]?.status === "cancelled"
        ? response.body
        : null;
    });
    expect(after.tasks[0].status).toBe("cancelled");
  });
});
