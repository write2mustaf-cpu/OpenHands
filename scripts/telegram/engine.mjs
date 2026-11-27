import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

import { ROLE, SUPPORT, TASK_STATUS, TOKEN_PATTERN } from "./constants.mjs";
import { normalizeTelegramId } from "./auth.mjs";
import {
  commandsForLanguage,
  connectionLabel,
  escapeHtml,
  formatDuration,
  languageName,
  resolveLanguage,
  roleLabel,
  statusLabel,
  supportKeyboard,
  t,
  taskSummaryLine,
  tasksKeyboard,
  welcomeKeyboard,
} from "./messages.mjs";
import { TelegramApi, TelegramApiError } from "./telegram-api.mjs";
import { redactSecrets } from "./redact.mjs";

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

function safeFilename(name, fallback) {
  const base = String(name || fallback || "file")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return base.slice(0, 120) || fallback || "file";
}

/**
 * Telegram long-polling engine: authorization, commands, smart cards, file
 * intake, task creation, and the live state consumed by the Canvas settings
 * page. All Telegram traffic goes through the injected TelegramApi instance,
 * which keeps the token out of this module's public state.
 */
export class TelegramBotEngine {
  constructor({
    store,
    api,
    agent,
    auth,
    runner,
    logger = null,
    stateDir,
    appUrl = "",
    apiBaseUrl = "",
    fetchImpl = globalThis.fetch,
    now = () => Date.now(),
    onUpdate = null,
  }) {
    this.store = store;
    this.api = api;
    this.agent = agent;
    this.auth = auth;
    this.runner = runner;
    this.logger = logger;
    this.stateDir = stateDir;
    this.appUrl = appUrl;
    this.apiBaseUrl = apiBaseUrl;
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.onUpdate = onUpdate;
    this.connection = "disconnected";
    this.bot = null;
    this.lastError = null;
    this.startedAt = null;
    this.polling = false;
    this.pollController = null;
    this.pendingUploads = new Map();
    this.pendingPromptOwner = new Map();
    this.resumed = false;
  }

  emit() {
    try {
      this.onUpdate?.();
    } catch {
      // UI listeners are best-effort.
    }
  }

  async start() {
    const token = this.store.getToken();
    if (!token) {
      this.connection = "disconnected";
      return;
    }
    this.api.setToken(token);
    this.logger?.addSecrets([token]);
    const config = this.store.getConfig();
    if (!config.enabled || !config.autoStart) {
      this.connection = "disconnected";
      return;
    }
    try {
      await this.connect();
    } catch (error) {
      this.connection = "error";
      this.lastError = redactSecrets(
        error instanceof Error ? error.message : String(error),
        [token, this.agent.sessionApiKey],
      );
      this.logger?.error("telegram.engine.autostart-failed", {
        message: this.lastError,
      });
    }
  }

  async connect() {
    if (this.polling) return { ok: true, bot: this.bot, already: true };
    const token = this.store.getToken();
    if (!token) throw new Error("No Telegram bot token is saved");
    this.api.setToken(token);
    this.logger?.addSecrets([token]);
    this.connection = "connecting";
    this.lastError = null;
    this.emit();

    let me;
    try {
      me = await this.api.getMe();
    } catch (error) {
      this.connection = "error";
      this.lastError = redactSecrets(
        error instanceof Error ? error.message : String(error),
        [token, this.agent.sessionApiKey],
      );
      this.emit();
      throw error;
    }
    this.bot = {
      id: me.id,
      username: me.username ?? "",
      firstName: me.first_name ?? "",
      canJoinGroups: Boolean(me.can_join_groups),
    };
    await this.api.deleteWebhook().catch((error) => {
      this.logger?.debug("telegram.engine.delete-webhook-failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
    await this.registerCommands().catch((error) => {
      this.logger?.warn("telegram.engine.commands-failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });

    this.connection = "connected";
    this.startedAt = new Date(this.now()).toISOString();
    this.polling = true;
    this.pollController = new AbortController();
    this.emit();
    void this.pollLoop(this.pollController.signal);
    if (!this.resumed) {
      this.resumed = true;
      this.runner.shuttingDown = false;
      await this.runner.init();
    }
    this.logger?.info("telegram.engine.connected", {
      username: this.bot.username,
    });
    return { ok: true, bot: this.bot };
  }

  async disconnect({ removeToken = false } = {}) {
    this.polling = false;
    this.pollController?.abort();
    this.pollController = null;
    this.connection = "disconnected";
    this.lastError = null;
    this.resumed = false;
    this.runner.stop();
    if (removeToken) {
      await this.store.clearToken();
      this.api.setToken(null);
      this.bot = null;
      this.startedAt = null;
    }
    this.emit();
    return { ok: true };
  }

  async registerCommands() {
    await Promise.all([
      this.api.setMyCommands({ commands: commandsForLanguage("en") }),
      this.api.setMyCommands({
        commands: commandsForLanguage("ar"),
        language_code: "ar",
      }),
    ]);
  }

  async pollLoop(signal) {
    let backoff = 1000;
    while (this.polling && !signal.aborted) {
      try {
        const updates = await this.api.getUpdates(
          { offset: this.store.getOffset(), timeout: 25 },
          { signal },
        );
        if (this.connection !== "connected") {
          this.connection = "connected";
          this.lastError = null;
          this.emit();
        }
        backoff = 1000;
        if (Array.isArray(updates)) {
          for (const update of updates) {
            await this.handleUpdate(update).catch((error) => {
              this.logger?.error("telegram.engine.update-failed", {
                updateId: update?.update_id,
                message: redactSecrets(
                  error instanceof Error ? error.message : String(error),
                  [this.api.token, this.agent.sessionApiKey],
                ),
              });
            });
            if (Number.isFinite(update?.update_id)) {
              await this.store.setOffset(update.update_id + 1);
            }
          }
        }
      } catch (error) {
        if (signal.aborted || !this.polling) break;
        const status = error instanceof TelegramApiError ? error.status : 0;
        const message = redactSecrets(
          error instanceof Error ? error.message : String(error),
          [this.api.token, this.agent.sessionApiKey],
        );
        this.lastError = message;
        this.connection = status === 401 ? "error" : "connecting";
        this.emit();
        this.logger?.warn("telegram.engine.poll-failed", {
          status,
          message,
          backoffMs: backoff,
        });
        if (status === 401) {
          this.polling = false;
          break;
        }
        if (status === 409) {
          await this.api.deleteWebhook().catch(() => {});
        }
        await sleep(backoff, signal).catch(() => {});
        backoff = Math.min(60_000, backoff * 2);
      }
    }
  }

  async handleUpdate(update) {
    if (update?.callback_query) {
      await this.handleCallback(update.callback_query);
      return;
    }
    if (update?.message) {
      await this.handleMessage(update.message);
    }
  }

  languageFor(from) {
    return resolveLanguage(
      this.store.getConfig().language,
      from?.language_code ?? "",
    );
  }

  async reply(chatId, text, { keyboard = null, parseMode = "HTML" } = {}) {
    if (!text) return null;
    try {
      return await this.api.sendMessage({
        chat_id: chatId,
        text,
        ...(parseMode ? { parse_mode: parseMode } : {}),
        disable_web_page_preview: true,
        ...(keyboard ? { reply_markup: keyboard } : {}),
      });
    } catch (error) {
      this.logger?.warn("telegram.engine.reply-failed", {
        chatId,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async handleMessage(message) {
    const from = message.from;
    const chat = message.chat;
    if (!from || from.is_bot || !chat) return;
    const lang = this.languageFor(from);
    const role = this.auth.roleFor(from.id);

    if (message.document || message.photo) {
      await this.handleUpload(message, lang);
      return;
    }

    const text = String(message.text ?? "").trim();
    if (!text) {
      await this.reply(
        chat.id,
        lang === "ar"
          ? "أرسل وصف المهمة نصاً، أو ارفع ملفاً ثم أرسل الوصف."
          : "Send a task description as text, or upload a file and then describe the task.",
      );
      return;
    }

    if (text.startsWith("/")) {
      await this.handleCommand({ message, from, chat, lang, role, text });
      return;
    }

    if (role === ROLE.NONE) {
      await this.reply(
        chat.id,
        t(lang, "denied", { id: from.id }),
        { keyboard: supportKeyboard(lang) },
      );
      return;
    }

    const rate = this.auth.checkRateLimit(from.id, "message", {
      limit: 20,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      await this.reply(chat.id, t(lang, "rateLimited", { seconds: rate.retryAfter }));
      return;
    }

    const pendingOwner = this.pendingPromptOwner.get(String(chat.id));
    if (
      this.store.isPendingPrompt(chat.id) &&
      (pendingOwner == null || Number(pendingOwner) === Number(from.id))
    ) {
      this.pendingPromptOwner.delete(String(chat.id));
      await this.store.setPendingPrompt(chat.id, false);
      await this.startTask({ from, chat, lang, prompt: text });
      return;
    }

    const active = this.activeTaskForChat(chat.id, from.id);
    if (active?.conversationId) {
      await this.reply(chat.id, t(lang, "followUp", { id: active.shortId }));
      await this.runner.enqueue({
        userId: from.id,
        chatId: chat.id,
        prompt: text,
        lang,
        username: from.username ?? from.first_name ?? "",
        conversationId: active.conversationId,
        isFollowUp: true,
      });
      return;
    }

    await this.startTask({ from, chat, lang, prompt: text });
  }

  async handleUpload(message, lang) {
    const from = message.from;
    const chat = message.chat;
    const role = this.auth.roleFor(from.id);
    if (role === ROLE.NONE) {
      await this.reply(chat.id, t(lang, "denied", { id: from.id }), {
        keyboard: supportKeyboard(lang),
      });
      return;
    }
    const rate = this.auth.checkRateLimit(from.id, "upload", {
      limit: 6,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      await this.reply(chat.id, t(lang, "rateLimited", { seconds: rate.retryAfter }));
      return;
    }

    const document = message.document;
    const photo = Array.isArray(message.photo)
      ? message.photo[message.photo.length - 1]
      : null;
    const fileId = document?.file_id ?? photo?.file_id;
    if (!fileId) return;
    const size = Number(document?.file_size ?? photo?.file_size ?? 0);
    if (size > 20 * 1024 * 1024) {
      await this.reply(
        chat.id,
        lang === "ar"
          ? "⚠️ حجم الملف أكبر من 20 ميغابايت."
          : "⚠️ The file is larger than 20 MB.",
      );
      return;
    }

    try {
      const file = await this.api.getFile(fileId);
      if (!file?.file_path) throw new Error("Telegram did not return a file path");
      const bytes = await this.api.downloadFile(file.file_path);
      const original = document?.file_name ?? `photo${extname(file.file_path) || ".jpg"}`;
      const filename = `${Date.now()}-${safeFilename(original, "upload")}`;
      const dir = join(this.stateDir, "uploads", String(chat.id));
      await mkdir(dir, { recursive: true });
      const destination = join(dir, filename);
      await writeFile(destination, bytes, { mode: 0o600 });
      const uploadKey = `${chat.id}:${from.id}`;
      const existing = this.pendingUploads.get(uploadKey) ?? [];
      existing.push(destination);
      this.pendingUploads.set(uploadKey, existing.slice(-8));
      await this.reply(
        chat.id,
        lang === "ar"
          ? `📎 تم استلام الملف وحفظه:\n<code>${escapeHtml(destination)}</code>\nأرسل الآن وصف المهمة، وسأرفق الملفات تلقائياً.`
          : `📎 File received and saved:\n<code>${escapeHtml(destination)}</code>\nNow send the task description; I will attach the files automatically.`,
      );
      await this.store.addAudit({
        type: "file.upload",
        userId: from.id,
        detail: `${original} (${bytes.length} bytes)`,
      });
    } catch (error) {
      await this.reply(
        chat.id,
        lang === "ar"
          ? "❌ تعذر تنزيل الملف من Telegram."
          : "❌ Could not download the file from Telegram.",
      );
      this.logger?.warn("telegram.engine.upload-failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async handleCommand({ from, chat, lang, role, text }) {
    const [raw, ...rest] = text.split(/\s+/);
    const command = raw.slice(1).split("@")[0].toLowerCase();
    const args = rest.join(" ").trim();

    if (command === "id") {
      await this.reply(
        chat.id,
        t(lang, "id", { id: from.id, role: roleLabel(lang, role) }),
      );
      return;
    }
    if (command === "pair") {
      if (!args) {
        await this.reply(
          chat.id,
          lang === "ar"
            ? "أرسل رمز الاقتران بعد الأمر: /pair ABC123"
            : "Send the pairing code after the command: /pair ABC123",
        );
        return;
      }
      const redeemed = await this.auth.redeemPairingCode(args, from.id);
      if (!redeemed) {
        await this.reply(chat.id, t(lang, "pairInvalid"));
        return;
      }
      await this.reply(
        chat.id,
        t(lang, "pairSuccess", { role: roleLabel(lang, redeemed) }),
        { keyboard: welcomeKeyboard(lang) },
      );
      return;
    }
    if (command === "start") {
      if (role === ROLE.NONE) {
        await this.reply(
          chat.id,
          t(lang, "welcomeUnknown", {
            name: escapeHtml(from.first_name ?? from.username ?? "there"),
            id: from.id,
          }),
          { keyboard: supportKeyboard(lang) },
        );
      } else {
        await this.reply(
          chat.id,
          t(lang, "welcome", {
            name: escapeHtml(from.first_name ?? from.username ?? "there"),
          }),
          { keyboard: welcomeKeyboard(lang) },
        );
      }
      return;
    }
    if (command === "help") {
      const suffix = role === ROLE.ADMIN ? t(lang, "helpAdmin") : "";
      await this.reply(chat.id, `${t(lang, "help")}${suffix}`, {
        keyboard: welcomeKeyboard(lang),
      });
      return;
    }
    if (role === ROLE.NONE) {
      await this.reply(
        chat.id,
        t(lang, "denied", { id: from.id }),
        { keyboard: supportKeyboard(lang) },
      );
      return;
    }

    const rate = this.auth.checkRateLimit(from.id, "command", {
      limit: 15,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      await this.reply(chat.id, t(lang, "rateLimited", { seconds: rate.retryAfter }));
      return;
    }

    switch (command) {
      case "new": {
        if (args) {
          await this.startTask({ from, chat, lang, prompt: args });
        } else {
          this.pendingPromptOwner.set(String(chat.id), from.id);
          await this.store.setPendingPrompt(chat.id, true);
          await this.reply(chat.id, t(lang, "newPrompt"), {
            keyboard: welcomeKeyboard(lang),
          });
        }
        return;
      }
      case "status":
        await this.sendStatus(chat.id, lang);
        return;
      case "tasks":
        await this.sendTasks(chat.id, lang, from, role);
        return;
      case "cancel": {
        if (args) {
          const task = this.findTask(args, { chatId: chat.id, userId: from.id, role });
          if (!task) {
            await this.reply(chat.id, t(lang, "taskNotFound"));
            return;
          }
          await this.runner.cancelTask(task.id, { userId: from.id });
        } else {
          const cancelled = await this.runner.cancelActiveForChat(chat.id, {
            userId: from.id,
          });
          if (!cancelled) await this.reply(chat.id, t(lang, "nothingToCancel"));
        }
        return;
      }
      case "retry": {
        if (!args) {
          await this.reply(
            chat.id,
            lang === "ar"
              ? "أرسل معرّف المهمة: /retry abc123"
              : "Send the task id: /retry abc123",
          );
          return;
        }
        const task = this.findTask(args, { chatId: chat.id, userId: from.id, role });
        if (!task) {
          await this.reply(chat.id, t(lang, "taskNotFound"));
          return;
        }
        const result = await this.runner.retryTask(task.id, { userId: from.id });
        if (!result.ok) await this.reply(chat.id, t(lang, "nothingToRetry"));
        return;
      }
      case "lang": {
        const requested = args.toLowerCase();
        if (!["ar", "en", "auto"].includes(requested)) {
          await this.reply(
            chat.id,
            lang === "ar"
              ? "استخدم /lang ar أو /lang en أو /lang auto"
              : "Use /lang ar, /lang en, or /lang auto",
          );
          return;
        }
        await this.store.updateConfig({ language: requested });
        await this.reply(chat.id, t(lang, "languageSet", {
          language: requested === "auto" ? "auto" : languageName(requested),
        }));
        return;
      }
      case "support":
        await this.sendSupport(chat.id, lang);
        return;
      case "channel":
        await this.reply(chat.id, t(lang, "channel", { url: SUPPORT.channel }), {
          keyboard: supportKeyboard(lang),
        });
        return;
      case "group":
        await this.reply(chat.id, t(lang, "group", { url: SUPPORT.group }), {
          keyboard: supportKeyboard(lang),
        });
        return;
      case "facebook":
        await this.reply(chat.id, t(lang, "facebook", { url: SUPPORT.facebook }), {
          keyboard: supportKeyboard(lang),
        });
        return;
      case "shamcash":
        await this.reply(chat.id, t(lang, "shamCash", { id: SUPPORT.shamCash }), {
          keyboard: supportKeyboard(lang),
        });
        return;
      case "workspace":
        await this.reply(chat.id, t(lang, "workspace", {
          path: escapeHtml(this.store.getConfig().defaultWorkspace || "(default)"),
        }));
        return;
      case "model": {
        const model = await this.agent.getModelName();
        await this.reply(chat.id, `🧠 <b>${escapeHtml(model ?? t(lang, "noModel"))}</b>`);
        return;
      }
      case "whoami":
        await this.reply(chat.id, t(lang, "whoami", {
          name: escapeHtml(from.first_name ?? from.username ?? ""),
          id: from.id,
          role: roleLabel(lang, role),
          language: lang,
        }));
        return;
      case "ping":
        await this.reply(chat.id, "🏓 pong");
        return;
      case "stats": {
        if (role !== ROLE.ADMIN) {
          await this.reply(chat.id, t(lang, "adminOnly"));
          return;
        }
        const stats = this.store.getStats();
        const runnerStats = this.runner.getStats();
        await this.reply(
          chat.id,
          `📊 <b>Stats</b>\nTasks: <b>${stats.tasksCreated}</b>\nCompleted: <b>${stats.tasksCompleted}</b>\nFailed: <b>${stats.tasksFailed}</b>\nActive: <b>${runnerStats.active}</b>\nQueued: <b>${runnerStats.queued}</b>\nAdmins: <b>${this.store.getConfig().adminUserIds.length}</b>\nAllowed: <b>${this.store.getConfig().allowedUserIds.length}</b>`,
        );
        return;
      }
      case "allow": {
        if (role !== ROLE.ADMIN) {
          await this.reply(chat.id, t(lang, "adminOnly"));
          return;
        }
        const id = normalizeTelegramId(args);
        if (!id) {
          await this.reply(chat.id, "Usage: /allow <telegram id>");
          return;
        }
        await this.auth.addUser(id);
        await this.reply(chat.id, t(lang, "allowSuccess", { id }));
        return;
      }
      case "deny": {
        if (role !== ROLE.ADMIN) {
          await this.reply(chat.id, t(lang, "adminOnly"));
          return;
        }
        const id = normalizeTelegramId(args);
        if (!id) {
          await this.reply(chat.id, "Usage: /deny <telegram id>");
          return;
        }
        await this.auth.removeUser(id);
        await this.reply(chat.id, t(lang, "denySuccess", { id }));
        return;
      }
      case "broadcast": {
        if (role !== ROLE.ADMIN) {
          await this.reply(chat.id, t(lang, "adminOnly"));
          return;
        }
        if (!args) {
          await this.reply(chat.id, "Usage: /broadcast <text>");
          return;
        }
        const count = await this.broadcast(args);
        await this.reply(chat.id, t(lang, "broadcastSent", { count }));
        return;
      }
      default:
        await this.reply(chat.id, t(lang, "unknownCommand"));
    }
  }

  async handleCallback(query) {
    const from = query.from;
    const chatId = query.message?.chat?.id;
    if (!from || !chatId) return;
    const lang = this.languageFor(from);
    const role = this.auth.roleFor(from.id);
    await this.api
      .answerCallbackQuery({ callback_query_id: query.id })
      .catch(() => {});

    if (role === ROLE.NONE) {
      await this.reply(chatId, t(lang, "denied", { id: from.id }), {
        keyboard: supportKeyboard(lang),
      });
      return;
    }

    const data = String(query.data ?? "");
    if (data === "nav:new") {
      this.pendingPromptOwner.set(String(chatId), from.id);
      await this.store.setPendingPrompt(chatId, true);
      await this.reply(chatId, t(lang, "newPrompt"), {
        keyboard: welcomeKeyboard(lang),
      });
      return;
    }
    if (data === "nav:tasks") {
      await this.sendTasks(chatId, lang, from, role);
      return;
    }
    if (data === "nav:status") {
      await this.sendStatus(chatId, lang);
      return;
    }
    if (data === "nav:support") {
      await this.sendSupport(chatId, lang);
      return;
    }
    if (data === "nav:shamcash") {
      await this.reply(chatId, t(lang, "shamCash", { id: SUPPORT.shamCash }), {
        keyboard: supportKeyboard(lang),
      });
      return;
    }
    if (data.startsWith("task:cancel:")) {
      const task = this.findTask(data.slice("task:cancel:".length), {
        chatId,
        userId: from.id,
        role,
      });
      if (!task) {
        await this.reply(chatId, t(lang, "taskNotFound"));
        return;
      }
      await this.runner.cancelTask(task.id, { userId: from.id });
      return;
    }
    if (data.startsWith("task:retry:")) {
      const task = this.findTask(data.slice("task:retry:".length), {
        chatId,
        userId: from.id,
        role,
      });
      if (!task) {
        await this.reply(chatId, t(lang, "taskNotFound"));
        return;
      }
      await this.runner.retryTask(task.id, { userId: from.id });
      return;
    }
    if (data === "lang:ar" || data === "lang:en") {
      await this.store.updateConfig({ language: data.slice(5) });
      await this.reply(
        chatId,
        t(lang, "languageSet", { language: languageName(data.slice(5)) }),
      );
    }
  }

  async sendStatus(chatId, lang) {
    const runnerStats = this.runner.getStats();
    const model = await this.agent.getModelName();
    const users =
      this.store.getConfig().openAccess
        ? "open"
        : String(
            new Set([
              ...this.store.getConfig().adminUserIds,
              ...this.store.getConfig().allowedUserIds,
            ]).size,
          );
    const uptime = this.startedAt
      ? formatDuration((this.now() - Date.parse(this.startedAt)) / 1000)
      : "—";
    await this.reply(
      chatId,
      t(lang, "status", {
        connection: connectionLabel(lang, this.connection),
        bot: this.bot?.username ? `@${escapeHtml(this.bot.username)}` : "—",
        uptime,
        active: runnerStats.active,
        queued: runnerStats.queued,
        users,
        model: escapeHtml(model ?? t(lang, "noModel")),
      }),
      { keyboard: welcomeKeyboard(lang) },
    );
  }

  async sendTasks(chatId, lang, from, role) {
    const tasks = this.store
      .listTasks(30)
      .filter(
        (task) =>
          role === ROLE.ADMIN || String(task.chatId) === String(chatId),
      )
      .slice(0, 10);
    if (!tasks.length) {
      await this.reply(chatId, t(lang, "noTasks"), {
        keyboard: tasksKeyboard(lang),
      });
      return;
    }
    const lines = tasks.map((task) => taskSummaryLine(task, lang));
    await this.reply(
      chatId,
      `${t(lang, "tasks")}\n\n${lines.join("\n")}`,
      { keyboard: tasksKeyboard(lang) },
    );
  }

  async sendSupport(chatId, lang) {
    await this.reply(
      chatId,
      t(lang, "support", {
        channel: SUPPORT.channel,
        group: SUPPORT.group,
        facebook: SUPPORT.facebook,
        shamCash: SUPPORT.shamCash,
        email: SUPPORT.email,
      }),
      { keyboard: supportKeyboard(lang) },
    );
  }

  async startTask({ from, chat, lang, prompt }) {
    const rate = this.auth.checkRateLimit(from.id, "task", {
      limit: 1,
      windowMs: 8000,
    });
    if (!rate.allowed) {
      await this.reply(chat.id, t(lang, "rateLimited", { seconds: rate.retryAfter }));
      return null;
    }
    const uploadKey = `${chat.id}:${from.id}`;
    const uploads = this.pendingUploads.get(uploadKey) ?? [];
    this.pendingUploads.delete(uploadKey);
    const withFiles = uploads.length
      ? `${prompt}\n\nAttached files:\n${uploads.map((file) => `- ${file}`).join("\n")}`
      : prompt;
    const task = await this.runner.enqueue({
      userId: from.id,
      chatId: chat.id,
      prompt: withFiles,
      lang,
      username: from.username ?? from.first_name ?? "",
    });
    await this.store.addAudit({
      type: "task.create",
      userId: from.id,
      detail: `#${task.shortId}: ${redactSecrets(prompt.slice(0, 200), [
        this.api.token,
        this.agent.sessionApiKey,
      ])}`,
    });
    return task;
  }

  activeTaskForChat(chatId, userId = null) {
    return Object.values(this.store.state.tasks)
      .filter(
        (task) =>
          String(task.chatId) === String(chatId) &&
          (userId == null || Number(task.userId) === Number(userId)) &&
          (task.status === TASK_STATUS.RUNNING ||
            task.status === TASK_STATUS.QUEUED),
      )
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  }

  findTask(idOrShort, { chatId, userId, role }) {
    const needle = String(idOrShort ?? "").trim().toLowerCase();
    if (!needle) return null;
    return (
      Object.values(this.store.state.tasks).find((task) => {
        const matches =
          task.id.toLowerCase() === needle ||
          task.shortId.toLowerCase() === needle ||
          task.id.toLowerCase().startsWith(needle);
        if (!matches) return false;
        if (role === ROLE.ADMIN) return true;
        return (
          String(task.chatId) === String(chatId) &&
          Number(task.userId) === Number(userId)
        );
      }) ?? null
    );
  }

  async broadcast(text) {
    const recipients = new Set([
      ...this.store.getConfig().adminUserIds,
      ...this.store.getConfig().allowedUserIds,
    ]);
    let sent = 0;
    for (const userId of recipients) {
      try {
        await this.api.sendMessage({
          chat_id: userId,
          text: `📣 ${escapeHtml(text)}`,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        });
        sent += 1;
      } catch {
        // Users who blocked the bot are skipped.
      }
    }
    await this.store.addAudit({
      type: "broadcast",
      detail: `${sent} recipients`,
    });
    return sent;
  }

  async testToken(token) {
    if (!TOKEN_PATTERN.test(String(token ?? "").trim())) {
      throw new Error("invalid-token-format");
    }
    const api = new TelegramApi({
      token: String(token).trim(),
      baseUrl: this.api.baseUrl,
      fetchImpl: this.fetchImpl,
      logger: this.logger,
      requestTimeoutMs: 15_000,
      maxRetries: 0,
    });
    const me = await api.getMe();
    return {
      id: me.id,
      username: me.username ?? "",
      firstName: me.first_name ?? "",
      canJoinGroups: Boolean(me.can_join_groups),
    };
  }

  async saveToken(token, { connect = true } = {}) {
    const clean = String(token ?? "").trim();
    const me = await this.testToken(clean);
    const previous = this.store.getToken();
    if (previous && previous !== clean && this.polling) {
      await this.disconnect();
    }
    await this.store.setToken(clean);
    await this.store.updateConfig({ enabled: true });
    this.api.setToken(clean);
    this.logger?.addSecrets([clean]);
    if (connect) await this.connect();
    this.emit();
    return { ok: true, bot: me };
  }

  async removeToken() {
    await this.disconnect({ removeToken: true });
    return { ok: true };
  }

  async updateConfig(patch) {
    const before = this.store.getConfig().maxConcurrentTasks;
    const config = await this.store.updateConfig(patch);
    if (config.maxConcurrentTasks !== before) this.runner.drain();
    this.emit();
    return config;
  }

  async createPairingCode({ role = ROLE.USER, ttlMinutes = 10 } = {}) {
    const code = await this.auth.createPairingCode({
      role,
      ttlMinutes,
      createdBy: "canvas",
    });
    this.emit();
    return code;
  }

  async broadcastFromCanvas(text) {
    return this.broadcast(text);
  }

  async cancelTaskFromCanvas(id, { userId = null } = {}) {
    const result = await this.runner.cancelTask(id, { userId });
    this.emit();
    return result;
  }

  async retryTaskFromCanvas(id, { userId = null } = {}) {
    const result = await this.runner.retryTask(id, { userId });
    this.emit();
    return result;
  }

  getLogs(limit = 100) {
    return this.logger?.getLines().slice(-limit) ?? [];
  }

  getState() {
    const config = this.store.getSafeConfig();
    const runnerStats = this.runner.getStats();
    const stats = this.store.getStats();
    const users =
      this.store.getConfig().openAccess
        ? null
        : new Set([
            ...this.store.getConfig().adminUserIds,
            ...this.store.getConfig().allowedUserIds,
          ]).size;
    return {
      configured: Boolean(config.hasToken),
      enabled: config.enabled,
      connection: this.connection,
      bot: this.bot,
      botLink: this.bot?.username ? `https://t.me/${this.bot.username}` : null,
      lastError: this.lastError,
      startedAt: this.startedAt,
      uptimeSeconds: this.startedAt
        ? Math.max(0, Math.round((this.now() - Date.parse(this.startedAt)) / 1000))
        : 0,
      config,
      access: this.auth.getAccessSummary(),
      stats: {
        ...stats,
        activeTasks: runnerStats.active,
        queuedTasks: runnerStats.queued,
        users,
      },
      tasks: this.store.listTasks(30).map((task) => this.publicTask(task)),
      logs: this.getLogs(120),
      support: SUPPORT,
      serverTime: new Date(this.now()).toISOString(),
    };
  }

  publicTask(task) {
    return {
      id: task.id,
      shortId: task.shortId,
      userId: task.userId,
      username: task.username,
      chatId: task.chatId,
      prompt: String(task.prompt ?? "").slice(0, 800),
      status: task.status,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt,
      conversationId: task.conversationId,
      workspace: task.workspace,
      lastAction: task.lastAction,
      error: task.error,
      files: task.files ?? [],
      queuePosition: task.queuePosition ?? null,
      lang: task.lang,
      statusLabel: statusLabel(task.lang, task.status),
    };
  }
}
