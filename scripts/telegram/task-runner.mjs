import { createHash, randomUUID } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import { basename, extname, join, relative } from "node:path";

import {
  MAX_FILES_PER_TASK,
  MAX_FILE_BYTES,
  SKIP_WORKSPACE_DIRS,
  TASK_STATUS,
} from "./constants.mjs";
import {
  escapeHtml,
  formatDuration,
  renderMarkdownForTelegram,
  splitMarkdown,
  statusLabel,
  t,
  taskCard,
  taskKeyboard,
} from "./messages.mjs";
import { redactSecrets } from "./redact.mjs";

const SENSITIVE_PATH =
  /(^|\/)(\.env(\..*)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|.*\.(pem|key|p12|pfx|jks|keystore|crt|der|p8)|id_rsa|id_ed25519|credentials|secrets?|auth\.json)(\/|$)/i;
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function hashText(text) {
  return createHash("sha1").update(text).digest("hex");
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("aborted"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason ?? new Error("aborted"));
      },
      { once: true },
    );
  });
}

function textFromMessageEvent(event) {
  const content = event?.llm_message?.content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

function eventKey(event) {
  if (event?.id) return event.id;
  return `${event?.kind ?? "event"}:${event?.timestamp ?? ""}:${hashText(
    JSON.stringify(event ?? {}),
  )}`;
}

function eventTimeMs(event) {
  const value = event?.timestamp;
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : null;
}

async function collectWorkspaceFiles(root, sinceMs) {
  const results = [];
  const cutoff = sinceMs - 3000;
  async function walk(dir, depth) {
    if (depth > 6 || results.length >= MAX_FILES_PER_TASK * 3) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= MAX_FILES_PER_TASK * 3) return;
      const full = join(dir, entry.name);
      const rel = relative(root, full).replace(/\\/g, "/");
      if (SENSITIVE_PATH.test(rel)) continue;
      if (entry.isDirectory()) {
        if (SKIP_WORKSPACE_DIRS.has(entry.name)) continue;
        await walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      let info;
      try {
        info = await stat(full);
      } catch {
        continue;
      }
      if (info.size <= 0 || info.size > MAX_FILE_BYTES) continue;
      if (info.mtimeMs < cutoff) continue;
      results.push({
        path: full,
        relative: rel,
        name: basename(full),
        size: info.size,
        mtimeMs: info.mtimeMs,
      });
    }
  }
  await walk(root, 0);
  return results
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, MAX_FILES_PER_TASK);
}

/**
 * Queue, execute, and report bot tasks. One Telegram chat can have one active
 * task at a time; the global limit comes from the settings page. Task state is
 * persisted after every meaningful transition so a restart can resume queued
 * work and tell the user what happened to running work.
 */
export class TaskRunner {
  constructor({
    store,
    api,
    agent,
    logger = null,
    stateDir,
    appUrl = "",
    onUpdate = null,
    now = () => Date.now(),
    pollIntervalMs = 2000,
    cardRefreshMs = 4000,
  }) {
    this.store = store;
    this.api = api;
    this.agent = agent;
    this.logger = logger;
    this.stateDir = stateDir;
    this.appUrl = appUrl;
    this.onUpdate = onUpdate;
    this.now = now;
    this.pollIntervalMs = pollIntervalMs;
    this.cardRefreshMs = cardRefreshMs;
    this.queue = [];
    this.active = new Map();
    this.draining = false;
    this.shuttingDown = false;
    this.confirmationNotices = new Set();
  }

  maxConcurrent() {
    return this.store.getConfig().maxConcurrentTasks ?? 2;
  }

  emit(task) {
    try {
      this.onUpdate?.(task);
    } catch {
      // A UI listener must never break a task.
    }
  }

  async init() {
    await this.resumeTasks();
  }

  async resumeTasks() {
    const tasks = Object.values(this.store.state.tasks);
    const notices = [];
    for (const task of tasks) {
      if (task.status === TASK_STATUS.QUEUED) {
        if (!this.queue.includes(task.id)) this.queue.push(task.id);
      } else if (task.status === TASK_STATUS.RUNNING) {
        if (task.conversationId) {
          task.status = TASK_STATUS.QUEUED;
          task.resume = true;
          task.lastAction = "resuming after restart";
          if (!this.queue.includes(task.id)) this.queue.push(task.id);
          notices.push(task);
        } else {
          task.status = TASK_STATUS.INTERRUPTED;
          task.finishedAt = new Date(this.now()).toISOString();
          task.error = "The bot restarted before the conversation was created.";
        }
      }
    }
    await this.store.saveState();
    this.refreshQueuePositions();
    await this.store.saveState();
    for (const task of notices) {
      await this.safeSend(task.chatId, t(task.lang, "taskInterrupted", { id: task.shortId }));
    }
    this.drain();
  }

  refreshQueuePositions() {
    this.queue.forEach((id, index) => {
      const task = this.store.getTask(id);
      if (task) task.queuePosition = index + 1;
    });
  }

  activeForUser(userId) {
    let count = 0;
    for (const id of this.active.keys()) {
      if (this.store.getTask(id)?.userId === userId) count += 1;
    }
    return count;
  }

  async enqueue({
    userId,
    chatId,
    messageId = null,
    prompt,
    lang = "en",
    username = "",
    conversationId = null,
    workspace: requestedWorkspace = null,
    isFollowUp = false,
  }) {
    const id = randomUUID();
    const shortId = id.slice(0, 6);
    const parentTask = conversationId
      ? Object.values(this.store.state.tasks).find(
          (candidate) => candidate.conversationId === conversationId,
        )
      : null;
    const workspace =
      parentTask?.workspace ||
      requestedWorkspace ||
      this.store.getConfig().defaultWorkspace ||
      join(this.stateDir, "workspaces", shortId);
    const task = {
      id,
      shortId,
      userId,
      chatId,
      messageId,
      prompt: String(prompt).trim(),
      lang: lang === "ar" ? "ar" : "en",
      username,
      status: TASK_STATUS.QUEUED,
      createdAt: new Date(this.now()).toISOString(),
      updatedAt: new Date(this.now()).toISOString(),
      startedAt: null,
      finishedAt: null,
      workspace,
      conversationId,
      isFollowUp,
      cardMessageId: null,
      queuePosition: null,
      lastAction: "",
      error: null,
      files: [],
      eventFloor: new Date(this.now()).toISOString(),
      seenEventIds: [],
      sentTextHashes: [],
      sawAgentMessage: false,
      remoteStatus: null,
    };
    await this.store.putTask(task);
    await this.store.incrementStat("tasksCreated");
    this.queue.push(id);
    this.refreshQueuePositions();
    await this.store.saveState();
    this.emit(task);
    await this.sendCard(task);
    this.drain();
    return task;
  }

  async sendCard(task) {
    try {
      const message = await this.api.sendMessage({
        chat_id: task.chatId,
        text: taskCard(task, task.lang),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: taskKeyboard(task, task.lang, this.appUrl),
      });
      if (message?.message_id) {
        task.cardMessageId = message.message_id;
        await this.store.updateTask(task.id, {
          cardMessageId: message.message_id,
        });
      }
    } catch (error) {
      this.logger?.warn("telegram.task.card-send-failed", {
        taskId: task.shortId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async refreshCard(task) {
    if (!task.cardMessageId) {
      await this.sendCard(task);
      return;
    }
    try {
      await this.api.editMessageText({
        chat_id: task.chatId,
        message_id: task.cardMessageId,
        text: taskCard(task, task.lang),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: taskKeyboard(task, task.lang, this.appUrl),
      });
    } catch (error) {
      const description = String(error?.description ?? error?.message ?? "");
      if (!description.includes("message is not modified")) {
        this.logger?.debug("telegram.task.card-edit-failed", {
          taskId: task.shortId,
          message: description,
        });
      }
    }
  }

  drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.active.size < this.maxConcurrent()) {
        const index = this.queue.findIndex((id) => {
          const task = this.store.getTask(id);
          if (!task) return false;
          return this.activeForUser(task.userId) === 0;
        });
        if (index === -1) break;
        const [id] = this.queue.splice(index, 1);
        const task = this.store.getTask(id);
        if (!task) continue;
        const controller = new AbortController();
        this.active.set(id, { controller });
        void this.runTask(id, controller)
          .catch((error) => this.failTask(id, error))
          .finally(() => {
            this.active.delete(id);
            this.drain();
          });
      }
      this.refreshQueuePositions();
    } finally {
      this.draining = false;
    }
  }

  async runTask(id, controller) {
    let task = this.store.getTask(id);
    if (!task) return;
    task = await this.store.updateTask(id, {
      status: TASK_STATUS.RUNNING,
      startedAt: new Date(this.now()).toISOString(),
      queuePosition: null,
      lastAction: task.resume ? "resuming" : "creating conversation",
    });
    if (!task.workspace) {
      task = await this.store.updateTask(id, {
        workspace: this.resolveWorkspace(task),
      });
    }
    this.emit(task);
    await this.refreshCard(task);

    try {
      if (!task.conversationId) {
        const conversation = await this.agent.createConversation({
          prompt: task.prompt,
          workspace: task.workspace,
          signal: controller.signal,
        });
        task = await this.store.updateTask(id, {
          conversationId: conversation.id,
          lastAction: "agent is starting",
        });
        await this.store.setSession(task.chatId, {
          conversationId: conversation.id,
          taskId: task.id,
          updatedAt: new Date(this.now()).toISOString(),
        });
      } else if (!task.resume) {
        // A follow-up reuses the conversation, so snapshot its existing events
        // before sending the new message. Without this the bot would replay
        // every earlier agent message in the chat.
        const existing = await this.agent
          .searchEvents(task.conversationId, { signal: controller.signal })
          .catch(() => []);
        task = await this.store.updateTask(id, {
          eventFloor: new Date(this.now()).toISOString(),
          ...(existing.length
            ? { seenEventIds: existing.map(eventKey).slice(-600) }
            : {}),
          sawAgentMessage: false,
        });
        await this.agent.sendUserMessage(task.conversationId, task.prompt, {
          signal: controller.signal,
        });
      }
      if (task.resume) {
        task = await this.store.updateTask(id, {
          resume: false,
          lastAction: "resumed",
        });
      }
      await this.poll(task, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) {
        // A shutdown is not a user cancellation: leave the task RUNNING so the
        // next start can resume it instead of losing the conversation.
        if (!this.shuttingDown) await this.markCancelled(id);
        return;
      }
      await this.failTask(id, error);
    }
  }

  async poll(task, signal) {
    const startedMs = Date.parse(task.startedAt) || this.now();
    const timeoutMs =
      (this.store.getConfig().taskTimeoutMinutes ?? 30) * 60_000;
    let lastCardAt = 0;
    let lastTypingAt = 0;
    let consecutiveErrors = 0;

    while (!signal.aborted) {
      let conversation;
      let events;
      try {
        conversation = await this.agent.getConversation(
          task.conversationId,
          { signal },
        );
        events = await this.agent.searchEvents(task.conversationId, {
          signal,
        });
        consecutiveErrors = 0;
      } catch (error) {
        if (signal.aborted) throw error;
        consecutiveErrors += 1;
        this.logger?.warn("telegram.task.poll-retry", {
          taskId: task.shortId,
          attempt: consecutiveErrors,
          message: error instanceof Error ? error.message : String(error),
        });
        if (consecutiveErrors >= 6) throw error;
        await sleep(2000 * consecutiveErrors, signal);
        continue;
      }
      task = await this.processEvents(task, events);
      const status = String(
        conversation?.execution_status ?? conversation?.status ?? "",
      );
      if (status) {
        task = await this.store.updateTask(task.id, { remoteStatus: status });
      }

      if (status === "finished") {
        // A follow-up can observe the previous turn's terminal status before
        // the Agent Server marks the newly posted message as running.
        if (
          task.isFollowUp &&
          !task.sawAgentMessage &&
          !task.error &&
          this.now() - startedMs < 3_000
        ) {
          await sleep(this.pollIntervalMs, signal);
          continue;
        }
        if (task.error) await this.failTask(task.id, task.error);
        else await this.completeTask(task.id);
        return;
      }
      if (status === "error" || status === "stuck") {
        await this.failTask(
          task.id,
          task.error || `Agent Server reported status "${status}".`,
        );
        return;
      }
      if (status === "idle" && (task.sawAgentMessage || task.error)) {
        if (task.error) await this.failTask(task.id, task.error);
        else await this.completeTask(task.id);
        return;
      }
      if (status === "paused" || status === "waiting_for_confirmation") {
        if (!this.confirmationNotices.has(task.id)) {
          this.confirmationNotices.add(task.id);
          await this.safeSend(
            task.chatId,
            t(task.lang, "agentUnavailable"),
            task.lang,
          );
        }
      }

      if (this.now() - startedMs > timeoutMs) {
        await this.agent.interrupt(task.conversationId, { signal }).catch(() => {});
        await this.failTask(task.id, t(task.lang, "timeout", { id: task.shortId }));
        return;
      }

      if (this.now() - lastCardAt > this.cardRefreshMs) {
        await this.refreshCard(task);
        lastCardAt = this.now();
      }
      if (this.now() - lastTypingAt > Math.max(4500, this.pollIntervalMs * 2)) {
        this.api
          .sendChatAction({ chat_id: task.chatId, action: "typing" })
          .catch(() => {});
        lastTypingAt = this.now();
      }
      await sleep(this.pollIntervalMs, signal);
    }
  }

  async processEvents(task, events) {
    if (!events.length) return task;
    const seen = new Set(task.seenEventIds);
    const sent = new Set(task.sentTextHashes);
    const floorMs = Date.parse(String(task.eventFloor ?? task.createdAt ?? ""));
    let changed = false;
    let lastAction = task.lastAction;
    let error = task.error;
    let sawAgentMessage = task.sawAgentMessage;

    for (const event of events) {
      const key = eventKey(event);
      if (seen.has(key)) continue;
      seen.add(key);
      const eventMs = eventTimeMs(event);
      if (Number.isFinite(floorMs) && eventMs !== null && eventMs < floorMs) {
        changed = true;
        continue;
      }
      changed = true;

      switch (event?.kind) {
        case "MessageEvent": {
          if (event.source !== "agent") break;
          const text = textFromMessageEvent(event);
          if (!text) break;
          const digest = hashText(text);
          if (sent.has(digest)) break;
          sent.add(digest);
          sawAgentMessage = true;
          await this.sendAgentText(task, text);
          break;
        }
        case "FinishEvent": {
          if (typeof event.message === "string" && event.message.trim()) {
            const digest = hashText(event.message.trim());
            if (!sent.has(digest)) {
              sent.add(digest);
              sawAgentMessage = true;
              await this.sendAgentText(task, event.message);
            }
          }
          break;
        }
        case "ActionEvent": {
          const action = event.action ?? {};
          lastAction =
            event.summary ||
            action.kind ||
            event.tool_call?.name ||
            action.type ||
            "working";
          break;
        }
        case "ObservationEvent": {
          const observation = event.observation;
          if (
            observation?.is_error ||
            observation?.error ||
            observation?.kind === "ErrorObservation"
          ) {
            lastAction = `⚠️ ${event.tool_name ?? "tool"} failed`;
          }
          break;
        }
        case "ConversationErrorEvent": {
          const value =
            event.detail ??
            event.message ??
            event.error ??
            event.code ??
            "Agent error";
          error =
            typeof value === "string" ? value : JSON.stringify(value);
          break;
        }
        default:
          break;
      }
    }

    if (changed) {
      task = await this.store.updateTask(task.id, {
        seenEventIds: [...seen].slice(-600),
        sentTextHashes: [...sent].slice(-300),
        lastAction,
        error: error
          ? redactSecrets(String(error), [
              this.api.token,
              this.agent.sessionApiKey,
            ]).slice(0, 2000)
          : null,
        sawAgentMessage,
      });
      this.emit(task);
    }
    return task;
  }

  async sendAgentText(task, text) {
    // Split before rendering so a chunk boundary can never cut an HTML tag in
    // half (Telegram rejects malformed entities).
    const chunks = splitMarkdown(text, 3200);
    for (let index = 0; index < chunks.length; index += 1) {
      await this.api.sendMessage({
        chat_id: task.chatId,
        text: renderMarkdownForTelegram(chunks[index]),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(index === chunks.length - 1
          ? { reply_markup: taskKeyboard(task, task.lang, this.appUrl) }
          : {}),
      });
    }
  }

  async completeTask(id) {
    let task = this.store.getTask(id);
    if (!task || task.status === TASK_STATUS.COMPLETED) return;
    const startedMs = Date.parse(task.startedAt) || this.now();
    const finishedAt = new Date(this.now()).toISOString();
    const duration = formatDuration((this.now() - startedMs) / 1000);
    const files = await collectWorkspaceFiles(task.workspace, startedMs).catch(
      () => [],
    );
    task = await this.store.updateTask(id, {
      status: TASK_STATUS.COMPLETED,
      finishedAt,
      lastAction: "completed",
      files: files.map((file) => file.relative),
      error: null,
    });
    await this.refreshCard(task);
    await this.safeSend(
      task.chatId,
      t(task.lang, "taskCompleted", { id: task.shortId, duration }),
    );
    if (files.length) {
      await this.sendFiles(task, files);
    }
    await this.store.incrementStat("tasksCompleted");
    await this.store.addAudit({
      type: "task.completed",
      userId: task.userId,
      detail: `#${task.shortId} in ${duration}`,
    });
    await this.store.pruneTasks();
    this.emit(task);
  }

  async failTask(id, error) {
    let task = this.store.getTask(id);
    if (!task) return;
    if (
      task.status === TASK_STATUS.CANCELLED ||
      task.status === TASK_STATUS.COMPLETED
    ) {
      return;
    }
    const message = redactSecrets(
      error instanceof Error ? error.message : String(error),
      [this.api.token, this.agent.sessionApiKey],
    ).slice(0, 1500);
    task = await this.store.updateTask(id, {
      status: TASK_STATUS.FAILED,
      finishedAt: new Date(this.now()).toISOString(),
      error: message,
      lastAction: "failed",
    });
    await this.refreshCard(task);
    await this.safeSend(
      task.chatId,
      t(task.lang, "taskFailed", { id: task.shortId, error: message }),
    );
    await this.store.incrementStat("tasksFailed");
    await this.store.addAudit({
      type: "task.failed",
      userId: task.userId,
      detail: `#${task.shortId}: ${message}`,
    });
    await this.store.pruneTasks();
    this.emit(task);
  }

  async markCancelled(id) {
    let task = this.store.getTask(id);
    if (!task || task.status === TASK_STATUS.CANCELLED) return task;
    task = await this.store.updateTask(id, {
      status: TASK_STATUS.CANCELLED,
      finishedAt: new Date(this.now()).toISOString(),
      lastAction: "cancelled",
    });
    await this.refreshCard(task);
    await this.safeSend(
      task.chatId,
      t(task.lang, "taskCancelled", { id: task.shortId }),
    );
    await this.store.addAudit({
      type: "task.cancelled",
      userId: task.userId,
      detail: `#${task.shortId}`,
    });
    await this.store.pruneTasks();
    this.emit(task);
    return task;
  }

  async cancelTask(id, { userId = null } = {}) {
    const task = this.store.getTask(id);
    if (!task) return { ok: false, reason: "not_found", task: null };
    if (
      task.status === TASK_STATUS.COMPLETED ||
      task.status === TASK_STATUS.FAILED ||
      task.status === TASK_STATUS.CANCELLED
    ) {
      return { ok: false, reason: "finished", task };
    }
    const queueIndex = this.queue.indexOf(id);
    if (queueIndex !== -1) this.queue.splice(queueIndex, 1);
    const active = this.active.get(id);
    if (active) {
      active.controller.abort();
      if (task.conversationId) {
        await this.agent.interrupt(task.conversationId).catch(() => {});
      }
    }
    await this.markCancelled(id);
    await this.store.addAudit({
      type: "task.cancel.request",
      userId: userId ?? task.userId,
      detail: `#${task.shortId}`,
    });
    this.drain();
    return { ok: true, task: this.store.getTask(id) };
  }

  async cancelActiveForChat(chatId, { userId = null } = {}) {
    const task = Object.values(this.store.state.tasks)
      .filter(
        (entry) =>
          String(entry.chatId) === String(chatId) &&
          (userId == null || Number(entry.userId) === Number(userId)) &&
          (entry.status === TASK_STATUS.RUNNING ||
            entry.status === TASK_STATUS.QUEUED),
      )
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    if (!task) return null;
    const result = await this.cancelTask(task.id, { userId });
    return result.ok ? result.task : null;
  }

  async retryTask(id, { userId = null } = {}) {
    const source = this.store.getTask(id);
    if (!source) return { ok: false, reason: "not_found", task: null };
    if (
      source.status === TASK_STATUS.RUNNING ||
      source.status === TASK_STATUS.QUEUED
    ) {
      return { ok: false, reason: "active", task: source };
    }
    const task = await this.enqueue({
      userId: source.userId,
      chatId: source.chatId,
      prompt: source.prompt,
      lang: source.lang,
      username: source.username,
      conversationId: null,
      workspace: source.workspace,
    });
    await this.store.addAudit({
      type: "task.retry",
      userId: userId ?? source.userId,
      detail: `#${source.shortId} -> #${task.shortId}`,
    });
    return { ok: true, task };
  }

  async sendFiles(task, files) {
    let sent = 0;
    for (const file of files) {
      try {
        const caption = `📄 <code>${escapeHtml(file.relative)}</code>`;
        if (IMAGE_EXTENSIONS.has(extname(file.name).toLowerCase())) {
          try {
            await this.api.sendPhoto({
              chatId: task.chatId,
              filePath: file.path,
              caption,
            });
          } catch {
            await this.api.sendDocument({
              chatId: task.chatId,
              filePath: file.path,
              caption,
            });
          }
        } else {
          await this.api.sendDocument({
            chatId: task.chatId,
            filePath: file.path,
            caption,
          });
        }
        sent += 1;
      } catch (error) {
        this.logger?.warn("telegram.task.file-send-failed", {
          taskId: task.shortId,
          file: file.relative,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (sent > 0) {
      await this.safeSend(
        task.chatId,
        t(task.lang, "filesSent", { count: sent }),
      );
    }
  }

  async safeSend(chatId, text, lang = "en") {
    try {
      await this.api.sendMessage({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      });
    } catch (error) {
      this.logger?.debug("telegram.task.message-send-failed", {
        chatId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  getStats() {
    return {
      active: this.active.size,
      queued: this.queue.length,
    };
  }

  stop() {
    this.shuttingDown = true;
    for (const { controller } of this.active.values()) controller.abort();
    this.active.clear();
    this.queue.length = 0;
  }

  getTaskStatusLabel(task) {
    return statusLabel(task.lang, task.status);
  }
}
