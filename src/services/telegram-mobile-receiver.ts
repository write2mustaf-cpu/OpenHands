import { ConversationClient } from "@openhands/typescript-client/clients";
import { RemoteWorkspace } from "@openhands/typescript-client/workspace/remote-workspace";
import AgentProfilesService from "#/api/agent-profiles-service/agent-profiles-service.api";
import AgentServerConversationService, {
  type CreateConversationOptions,
} from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { getActiveBackend } from "#/api/backend-registry/active-store";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { getAgentServerWorkingDir } from "#/api/agent-server-config";
import { uploadFilesToConversation } from "#/api/conversation-file-upload.api";
import EventService from "#/api/event-service/event-service.api";
import {
  isActionEvent,
  isAgentErrorEvent,
  isMessageEvent,
} from "#/types/agent-server/type-guards";
import {
  messageEventText,
  splitTelegramText,
  toTelegramHtml,
} from "./telegram-mobile-format";
import {
  clearSessions,
  getSession,
  listSessionChatIds,
  removeSession,
  setSession,
  type TelegramMobileSession,
} from "./telegram-mobile-sessions";
import {
  QuotaExceededError,
  QuotaUnavailableError,
  commitQuota,
  newQuotaOperationId,
  releaseQuota,
  reserveQuota,
} from "#/services/quota-service";

const TELEGRAM_API = "https://api.telegram.org";
const TOKEN_KEY = "openhands.telegram.mobile.token";
const OFFSET_KEY = "openhands.telegram.mobile.offset";
const TOKEN_PATTERN = /^\d{5,}:[A-Za-z0-9_-]{20,}$/;
const POLL_INTERVAL_MS = 2_500;
const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;

export type MobileTelegramState = "stopped" | "starting" | "running" | "error";

export interface MobileTelegramBot {
  id: number;
  username: string;
  firstName: string;
}

export interface MobileTelegramMessage {
  chatId: number;
  text: string;
  from: string;
  at: string;
}

export interface MobileTelegramStatus {
  state: MobileTelegramState;
  bot: MobileTelegramBot | null;
  error: string | null;
  received: number;
  lastMessage: MobileTelegramMessage | null;
  conversationId: string | null;
  conversationTitle: string | null;
  startedAt: string | null;
}

export class TelegramApiError extends Error {
  readonly code: number | null;

  readonly retryAfter: number | null;

  constructor(
    message: string,
    code: number | null = null,
    retryAfter: number | null = null,
  ) {
    super(message);
    this.name = "TelegramApiError";
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

interface TelegramResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
}

interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
}

interface TelegramFileRef {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

interface TelegramMessage {
  text?: string;
  caption?: string;
  chat?: { id?: number };
  from?: { first_name?: string; username?: string };
  photo?: TelegramFileRef[];
  document?: TelegramFileRef;
}

interface TelegramCallbackQuery {
  id: string;
  data?: string;
  message?: { chat?: { id?: number } };
}

interface TelegramInlineKeyboardMarkup {
  inline_keyboard: { text: string; callback_data: string }[][];
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

interface TelegramFileInfo {
  file_path?: string;
  file_size?: number;
}

interface Watcher {
  failures: number;
  conversation: AppConversation | null;
  fetchedAt: number;
}

function readStorage(key: string): string | null {
  try {
    return typeof window === "undefined"
      ? null
      : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in a private WebView; the receiver still runs.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function errorText(error: unknown): string {
  if (error instanceof TelegramApiError) {
    return error.code ? `${error.message} (${error.code})` : error.message;
  }
  return error instanceof Error ? error.message : "Telegram request failed.";
}

function initialStatus(): MobileTelegramStatus {
  return {
    state: "stopped",
    bot: null,
    error: null,
    received: 0,
    lastMessage: null,
    conversationId: null,
    conversationTitle: null,
    startedAt: null,
  };
}

function conversationLabel(conversation: AppConversation): string {
  return conversation.title?.trim() || "Untitled conversation";
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n… (${value.length - max} characters omitted)`;
}

const COMMAND_ALIASES: Record<string, string> = {
  "/جديد": "/new",
  "/الجديدة": "/new",
  "/الحالية": "/current",
  "/الحالي": "/current",
  "/حالة": "/status",
  "/إيقاف": "/stop",
  "/ايقاف": "/stop",
  "/استكمال": "/continue",
  "/متابعة": "/continue",
  "/إعادة": "/retry",
  "/اعادة": "/retry",
  "/ملفات": "/files",
  "/الملفات": "/files",
  "/مساعدة": "/help",
};

function commandHelp(): string {
  return [
    "🤖 OpenHands Agent Canvas",
    "",
    "Send any task in natural language. The bot keeps one conversation per chat, and replies from the app are mirrored here.",
    "",
    "Commands",
    "/new — start a new conversation",
    "/current — show the current conversation",
    "/conversations — list recent conversations",
    "/switch <id> — attach to a conversation",
    "/stop — interrupt the current run",
    "/continue — resume the current conversation",
    "/retry — resend the last prompt",
    "/status — show the current conversation",
    "/title <text> — rename the conversation",
    "/files — changed files with one-tap download",
    "/file <path> — send a workspace file here",
    "/ls [path] — list workspace files",
    "/read <path> — show a text file",
    "/git — list changed files",
    "/diff — show the current diff",
    "/verbose — toggle tool-call progress",
    "/id — show this chat ID",
    "/help — show this help",
    "",
    "أرسل أي مهمة بلغة طبيعية. يحتفظ البوت بمحادثة واحدة لكل دردشة، وتظهر ردود التطبيق هنا أيضاً.",
    "",
    "أوامر عربية: /جديد /الحالية /استكمال /إيقاف /مساعدة /ملفات /حالة /إعادة",
  ].join("\n");
}

function keyboard(): TelegramInlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: "🆕 New", callback_data: "new" },
        { text: "📂 Conversations", callback_data: "list" },
      ],
      [
        { text: "📍 Current", callback_data: "current" },
        { text: "⏹ Stop", callback_data: "stop" },
      ],
      [
        { text: "❓ Help", callback_data: "help" },
        { text: "▶️ Continue", callback_data: "continue" },
      ],
      [
        { text: "📦 Files", callback_data: "files" },
        { text: "🔁 Retry", callback_data: "retry" },
      ],
    ],
  };
}

class TelegramMobileReceiver {
  private token: string | null = null;

  private offset = 0;

  private status: MobileTelegramStatus = initialStatus();

  private listeners = new Set<(status: MobileTelegramStatus) => void>();

  private controller: AbortController | null = null;

  private watchers = new Map<number, Watcher>();

  private stopped = true;

  constructor() {
    this.token = readStorage(TOKEN_KEY);
    const savedOffset = Number.parseInt(readStorage(OFFSET_KEY) ?? "", 10);
    this.offset = Number.isSafeInteger(savedOffset) ? savedOffset : 0;
  }

  getStatus = (): MobileTelegramStatus => this.status;

  hasToken = (): boolean => Boolean(this.token);

  subscribe = (
    listener: (status: MobileTelegramStatus) => void,
  ): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(partial: Partial<MobileTelegramStatus>): void {
    this.status = { ...this.status, ...partial };
    for (const listener of this.listeners) listener(this.status);
  }

  saveToken(token: string): void {
    const next = token.trim();
    if (!TOKEN_PATTERN.test(next)) {
      throw new TelegramApiError(
        "That does not look like a Telegram bot token.",
      );
    }
    if (this.token !== next) {
      this.offset = 0;
      writeStorage(OFFSET_KEY, null);
    }
    this.token = next;
    writeStorage(TOKEN_KEY, next);
    this.emit({ error: null });
  }

  clearToken(): void {
    this.stop();
    this.token = null;
    writeStorage(TOKEN_KEY, null);
    writeStorage(OFFSET_KEY, null);
    clearSessions();
    this.offset = 0;
    this.emit(initialStatus());
  }

  async testToken(token?: string): Promise<MobileTelegramBot> {
    const candidate = (token ?? this.token ?? "").trim();
    if (!candidate) throw new TelegramApiError("Enter a bot token first.");
    if (!TOKEN_PATTERN.test(candidate)) {
      throw new TelegramApiError(
        "That does not look like a Telegram bot token.",
      );
    }
    return this.getMe(candidate);
  }

  async start(token?: string): Promise<void> {
    if (token?.trim()) this.saveToken(token);
    if (!this.token) throw new TelegramApiError("Enter a bot token first.");
    if (!this.stopped) return;

    this.stopped = false;
    this.emit({
      state: "starting",
      error: null,
      startedAt: new Date().toISOString(),
    });

    try {
      const bot = await this.getMe(this.token);
      await this.call(this.token, "deleteWebhook", {
        drop_pending_updates: "false",
      });
      await this.installCommands(this.token);
      this.emit({ state: "running", bot, error: null });
      for (const chatId of listSessionChatIds()) this.startWatcher(chatId);
      void this.poll();
    } catch (error) {
      this.stopped = true;
      this.emit({
        state: "error",
        error: errorText(error),
        startedAt: null,
      });
      throw error;
    }
  }

  stop(): void {
    this.stopped = true;
    this.controller?.abort();
    this.controller = null;
    this.watchers.clear();
    if (this.status.state !== "stopped") {
      this.emit({ state: "stopped", startedAt: null });
    }
  }

  private async installCommands(token: string): Promise<void> {
    const english = [
      { command: "new", description: "Start a new conversation" },
      { command: "current", description: "Show the current conversation" },
      { command: "conversations", description: "List recent conversations" },
      { command: "switch", description: "Attach to a conversation by ID" },
      { command: "stop", description: "Interrupt the current run" },
      { command: "continue", description: "Resume the current conversation" },
      { command: "retry", description: "Resend the last prompt" },
      { command: "status", description: "Show the current conversation" },
      { command: "title", description: "Rename the conversation" },
      { command: "files", description: "Changed files with download buttons" },
      { command: "file", description: "Send a workspace file" },
      { command: "ls", description: "List workspace files" },
      { command: "read", description: "Show a text file" },
      { command: "git", description: "List changed files" },
      { command: "diff", description: "Show the current diff" },
      { command: "verbose", description: "Toggle tool-call progress" },
      { command: "help", description: "Show help" },
    ];
    const arabic = [
      { command: "new", description: "بدء محادثة جديدة" },
      { command: "current", description: "عرض المحادثة الحالية" },
      { command: "conversations", description: "عرض المحادثات الأخيرة" },
      { command: "switch", description: "الانتقال إلى محادثة بالمعرّف" },
      { command: "stop", description: "إيقاف التنفيذ الحالي" },
      { command: "continue", description: "استكمال المحادثة الحالية" },
      { command: "retry", description: "إعادة إرسال آخر طلب" },
      { command: "status", description: "عرض المحادثة الحالية" },
      { command: "title", description: "إعادة تسمية المحادثة" },
      { command: "files", description: "الملفات المتغيرة مع أزرار التنزيل" },
      { command: "file", description: "إرسال ملف من مساحة العمل" },
      { command: "ls", description: "عرض ملفات مساحة العمل" },
      { command: "read", description: "عرض ملف نصي" },
      { command: "git", description: "عرض الملفات المتغيرة" },
      { command: "diff", description: "عرض الفروقات الحالية" },
      { command: "verbose", description: "إظهار خطوات الأدوات" },
      { command: "help", description: "عرض المساعدة" },
    ];
    await this.call(token, "setMyCommands", {
      commands: JSON.stringify(english),
    });
    await this.call(token, "setMyCommands", {
      commands: JSON.stringify(arabic),
      language_code: "ar",
    }).catch(() => undefined);
  }

  private async getMe(token: string): Promise<MobileTelegramBot> {
    const user = await this.call<TelegramUser>(token, "getMe");
    return {
      id: user.id,
      username: user.username ?? String(user.id),
      firstName: user.first_name ?? "Telegram bot",
    };
  }

  private async call<T>(
    token: string,
    method: string,
    params: Record<string, string> = {},
    signal?: AbortSignal,
  ): Promise<T> {
    const query = new URLSearchParams(params);
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(
        `${TELEGRAM_API}/bot${token}/${method}${suffix}`,
        {
          method: "GET",
          signal,
          cache: "no-store",
        },
      );
      try {
        return await this.readResponse<T>(response);
      } catch (error) {
        const retryable =
          error instanceof TelegramApiError && error.code === 429;
        if (!retryable || attempt === 2) throw error;
        const waitMs = (error.retryAfter ?? 1) * 1_000 * (attempt + 1);
        await sleep(Math.min(waitMs, 10_000));
      }
    }
    throw new TelegramApiError("Telegram request failed.");
  }

  private async readResponse<T>(response: Response): Promise<T> {
    let payload: TelegramResponse<T> | null = null;
    try {
      payload = (await response.json()) as TelegramResponse<T>;
    } catch {
      payload = null;
    }
    if (!response.ok || !payload?.ok || payload.result === undefined) {
      throw new TelegramApiError(
        payload?.description ?? `Telegram returned HTTP ${response.status}.`,
        payload?.error_code ?? response.status,
        payload?.parameters?.retry_after ?? null,
      );
    }
    return payload.result;
  }

  private async poll(): Promise<void> {
    while (!this.stopped) {
      const controller = new AbortController();
      this.controller = controller;
      const timer = window.setTimeout(() => controller.abort(), 35_000);
      try {
        const updates = await this.call<TelegramUpdate[]>(
          this.token!,
          "getUpdates",
          {
            offset: String(this.offset),
            timeout: "25",
            allowed_updates: JSON.stringify(["message", "callback_query"]),
          },
          controller.signal,
        );
        for (const update of updates) {
          if (!Number.isSafeInteger(update.update_id)) continue;
          await this.handleUpdate(update);
          this.offset = Math.max(this.offset, update.update_id + 1);
          writeStorage(OFFSET_KEY, String(this.offset));
        }
      } catch (error) {
        if (this.stopped) break;
        if (error instanceof DOMException && error.name === "AbortError") {
          continue;
        }
        this.emit({ state: "error", error: errorText(error) });
        await sleep(3_000);
        if (!this.stopped) this.emit({ state: "running", error: null });
      } finally {
        window.clearTimeout(timer);
        if (this.controller === controller) this.controller = null;
      }
    }
  }

  private async handleUpdate(update: TelegramUpdate): Promise<void> {
    if (update.callback_query) {
      await this.handleCallback(update.callback_query);
      return;
    }
    const message = update.message;
    const chatId = message?.chat?.id;
    if (!chatId) return;

    const from =
      message.from?.username ?? message.from?.first_name ?? String(chatId);
    const text = message.text?.trim() ?? "";
    const caption = message.caption?.trim() ?? "";
    this.emit({
      received: this.status.received + 1,
      lastMessage: {
        chatId,
        text: (text || caption || "📎 Attachment").slice(0, 500),
        from,
        at: new Date().toISOString(),
      },
    });

    if (text.startsWith("/")) {
      await this.handleCommand(chatId, text);
      return;
    }
    if (text) {
      await this.handleTask(chatId, text);
      return;
    }
    if (message.photo?.length || message.document) {
      await this.handleUploadedFile(chatId, message, caption);
    }
  }

  private async handleCommand(chatId: number, text: string): Promise<void> {
    const rawCommand = text.split(/\s+/, 1)[0].toLowerCase();
    const command = COMMAND_ALIASES[rawCommand] ?? rawCommand;
    const args = text.slice(rawCommand.length).trim();

    switch (command) {
      case "/start":
      case "/help":
        await this.sendHelp(chatId);
        return;
      case "/id":
        await this.sendText(chatId, `🆔 Chat ID: \`${chatId}\``);
        return;
      case "/new":
        await this.handleNew(chatId);
        return;
      case "/current":
      case "/status":
        await this.handleCurrent(chatId);
        return;
      case "/conversations":
        await this.handleConversations(chatId);
        return;
      case "/switch":
        await this.handleSwitch(chatId, args);
        return;
      case "/stop":
        await this.handleStop(chatId);
        return;
      case "/continue":
        await this.handleContinue(chatId);
        return;
      case "/retry":
        await this.handleRetry(chatId);
        return;
      case "/files":
        await this.handleChangedFiles(chatId);
        return;
      case "/title":
      case "/rename":
        await this.handleTitle(chatId, args);
        return;
      case "/file":
      case "/send":
        await this.handleFile(chatId, args);
        return;
      case "/ls":
        await this.handleListFiles(chatId, args);
        return;
      case "/read":
        await this.handleReadFile(chatId, args);
        return;
      case "/git":
        await this.handleGitChanges(chatId);
        return;
      case "/diff":
        await this.handleGitDiff(chatId);
        return;
      case "/verbose":
        await this.handleVerbose(chatId, args);
        return;
      default:
        await this.sendHelp(chatId);
    }
  }

  private async handleCallback(query: TelegramCallbackQuery): Promise<void> {
    const chatId = query.message?.chat?.id;
    await this.call(this.token!, "answerCallbackQuery", {
      callback_query_id: query.id,
    }).catch(() => undefined);
    if (!chatId) return;
    const data = query.data ?? "";
    if (data.startsWith("switch:")) {
      await this.handleSwitch(chatId, data.slice("switch:".length));
      return;
    }
    if (data.startsWith("ask:")) {
      await this.handleAskAnswer(chatId, data);
      return;
    }
    if (data.startsWith("file:")) {
      await this.handleFileIndex(chatId, data);
      return;
    }
    switch (data) {
      case "new":
        await this.handleNew(chatId);
        break;
      case "list":
        await this.handleConversations(chatId);
        break;
      case "current":
        await this.handleCurrent(chatId);
        break;
      case "stop":
        await this.handleStop(chatId);
        break;
      case "continue":
        await this.handleContinue(chatId);
        break;
      case "files":
        await this.handleChangedFiles(chatId);
        break;
      case "retry":
        await this.handleRetry(chatId);
        break;
      default:
        await this.sendHelp(chatId);
    }
  }

  private async sendHelp(chatId: number): Promise<void> {
    await this.sendText(chatId, commandHelp(), keyboard());
  }

  private async handleNew(chatId: number): Promise<void> {
    this.stopWatcher(chatId);
    removeSession(chatId);
    this.emit({ conversationId: null, conversationTitle: null });
    await this.sendText(
      chatId,
      "🆕 **New conversation**\nSend the first task now.\n\nأرسل المهمة الأولى الآن.",
      keyboard(),
    );
  }

  private async handleCurrent(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(
        chatId,
        "لا توجد محادثة بعد. أرسل مهمة أو استخدم /new.\nNo conversation yet. Send a task or use /new.",
        keyboard(),
      );
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      session.title = conversation.title;
      setSession(chatId, session);
      this.emit({
        conversationId: conversation.id,
        conversationTitle: conversation.title,
      });
      await this.sendText(
        chatId,
        [
          `📍 **${conversationLabel(conversation)}**`,
          `🆔 \`${conversation.id}\``,
          `⚙️ ${conversation.execution_status ?? "unknown"}`,
          `🔁 ${session.verbose ? "verbose on" : "verbose off"}`,
        ].join("\n"),
        keyboard(),
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not load the conversation: ${errorText(error)}`,
      );
    }
  }

  private async handleConversations(chatId: number): Promise<void> {
    try {
      const page = await AgentServerConversationService.searchConversations(10);
      const items = (page.items ?? []).slice(0, 10);
      if (items.length === 0) {
        await this.sendText(chatId, "No conversations found.");
        return;
      }
      const lines = items.map((conversation, index) => {
        const title = conversationLabel(conversation);
        const status = conversation.execution_status ?? "unknown";
        return `${index + 1}. **${title}**\n   \`${conversation.id}\` · ${status}`;
      });
      const conversationButtons = items
        .map((conversation, index) => [
          {
            text: `${index + 1}. ${conversationLabel(conversation)}`.slice(
              0,
              60,
            ),
            callback_data: `switch:${conversation.id}`,
          },
        ])
        .filter((row) => row[0].callback_data.length <= 64);
      await this.sendText(
        chatId,
        [
          "📂 **Recent conversations**",
          ...lines,
          "",
          "Tap a conversation, or use /switch <id>.",
        ].join("\n"),
        {
          inline_keyboard: [
            ...conversationButtons,
            [
              { text: "🆕 New", callback_data: "new" },
              { text: "📍 Current", callback_data: "current" },
            ],
          ],
        },
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not list conversations: ${errorText(error)}`,
      );
    }
  }

  private async handleSwitch(chatId: number, id: string): Promise<void> {
    if (!id) {
      await this.handleCurrent(chatId);
      return;
    }
    try {
      const conversation = await this.getConversation(id);
      const baseline = await this.baselineConversation(conversation);
      this.stopWatcher(chatId);
      setSession(chatId, {
        conversationId: conversation.id,
        title: conversation.title,
        lastTimestamp: baseline.lastTimestamp,
        seenIds: baseline.seenIds,
        pendingEchoes: [],
        lastList: [],
        verbose: false,
      });
      this.emit({
        conversationId: conversation.id,
        conversationTitle: conversation.title,
      });
      this.startWatcher(chatId);
      await this.sendText(
        chatId,
        `🔗 Attached to **${conversationLabel(conversation)}**\n\`${conversation.id}\`\n\nNew messages in the app will appear here.`,
        keyboard(),
      );
    } catch (error) {
      await this.sendText(chatId, `⚠️ Could not attach: ${errorText(error)}`);
    }
  }

  private async handleStop(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No active conversation to stop.");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      const client = new ConversationClient(
        getAgentServerClientOptions({
          conversationUrl: conversation.conversation_url,
          sessionApiKey: conversation.session_api_key,
        }),
      );
      await client.interruptConversation(conversation.id);
      await this.sendText(chatId, "⏹ Stop requested.", keyboard());
    } catch (error) {
      await this.sendText(chatId, `⚠️ Could not stop: ${errorText(error)}`);
    }
  }

  private async handleContinue(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet. Send a task first.");
      return;
    }
    await this.sendTyping(chatId);
    await this.sendToConversation(
      chatId,
      session,
      "Continue from where you stopped. Do not repeat work that is already complete.",
    );
    await this.sendText(chatId, "▶️ Continue requested.", keyboard());
  }

  private async handleRetry(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session?.lastPrompt) {
      await this.sendText(
        chatId,
        "No previous prompt to retry. Send a task first.",
      );
      return;
    }
    await this.sendTyping(chatId);
    await this.sendToConversation(chatId, session, session.lastPrompt);
    await this.sendText(
      chatId,
      `🔁 Retrying: **${truncate(session.lastPrompt, 400)}**`,
      keyboard(),
    );
  }

  private async handleChangedFiles(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet. Send a task first.");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      const workspace = this.getWorkspace(conversation);
      const changes = await workspace.gitChanges(workspace.workingDir, {
        ref: "HEAD",
      });
      const paths = changes.map((change) => change.path).filter(Boolean);
      setSession(chatId, { ...session, lastList: paths.slice(0, 20) });
      if (paths.length === 0) {
        await this.sendText(chatId, "✅ No changed files to download.");
        return;
      }
      const buttons = paths.slice(0, 10).map((path, index) => [
        {
          text: `📄 ${path.split(/[\\/]/).pop() || path}`.slice(0, 60),
          callback_data: `file:${index}`,
        },
      ]);
      await this.sendText(
        chatId,
        [
          "📦 **Changed files**",
          "",
          ...paths.slice(0, 10).map((path, index) => `${index + 1}. ${path}`),
          paths.length > 10 ? `… and ${paths.length - 10} more` : "",
          "",
          "Tap a file to receive it here.",
        ].join("\n"),
        { inline_keyboard: buttons },
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not list files: ${errorText(error)}`,
      );
    }
  }

  private async handleFileIndex(chatId: number, data: string): Promise<void> {
    const index = Number.parseInt(data.slice("file:".length), 10);
    const session = getSession(chatId);
    const path = session?.lastList[index];
    if (!path) {
      await this.sendText(chatId, "⚠️ This file button is no longer valid.");
      return;
    }
    await this.handleFile(chatId, path);
  }

  private async handleTitle(chatId: number, title: string): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet.");
      return;
    }
    if (!title.trim()) {
      await this.sendText(
        chatId,
        `Current title: **${session.title || "Untitled conversation"}**\nUsage: /title <new title>`,
      );
      return;
    }
    try {
      const conversation =
        await AgentServerConversationService.updateConversationTitle(
          session.conversationId,
          title.trim(),
        );
      setSession(chatId, { ...session, title: conversation.title });
      this.emit({
        conversationId: conversation.id,
        conversationTitle: conversation.title,
      });
      await this.sendText(
        chatId,
        `✏️ Renamed to **${conversationLabel(conversation)}**`,
      );
    } catch (error) {
      await this.sendText(chatId, `⚠️ Could not rename: ${errorText(error)}`);
    }
  }

  private async handleListFiles(chatId: number, path: string): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet. Send a task first.");
      return;
    }
    const target = path.trim() || ".";
    try {
      const conversation = await this.getConversation(session.conversationId);
      const workspace = this.getWorkspace(conversation);
      const result = await workspace.executeCommand(
        `ls -la -- ${shellQuote(target)}`,
        undefined,
        60,
      );
      const output = (result.stdout || result.stderr).trim();
      await this.sendText(
        chatId,
        `📂 **${target}**\n\`\`\`\n${truncate(output || "(empty)", 3_200)}\n\`\`\``,
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not list files: ${errorText(error)}`,
      );
    }
  }

  private async handleReadFile(chatId: number, path: string): Promise<void> {
    if (!path.trim()) {
      await this.sendText(chatId, "Usage: /read <path>");
      return;
    }
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet. Send a task first.");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      const workspace = this.getWorkspace(conversation);
      const text = await workspace.downloadAsText(path.trim());
      await this.sendText(
        chatId,
        `📄 **${path.trim()}**\n\`\`\`\n${truncate(text, 12_000)}\n\`\`\``,
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not read file: ${errorText(error)}`,
      );
    }
  }

  private async handleGitChanges(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet. Send a task first.");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      const workspace = this.getWorkspace(conversation);
      const changes = await workspace.gitChanges(workspace.workingDir, {
        ref: "HEAD",
      });
      if (changes.length === 0) {
        await this.sendText(chatId, "✅ No local changes.");
        return;
      }
      const lines = changes
        .slice(0, 40)
        .map((change) => `${change.status} ${change.path}`);
      await this.sendText(
        chatId,
        [
          "🌿 **Changed files**",
          "```",
          ...lines,
          "```",
          changes.length > 40 ? `… and ${changes.length - 40} more` : "",
        ].join("\n"),
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not read Git changes: ${errorText(error)}`,
      );
    }
  }

  private async handleGitDiff(chatId: number): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet. Send a task first.");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      const workspace = this.getWorkspace(conversation);
      const result = await workspace.gitDiff(workspace.workingDir, {
        ref: "HEAD",
      });
      const diff = result.diff?.trim();
      if (!diff) {
        await this.sendText(chatId, "✅ No diff against HEAD.");
        return;
      }
      await this.sendText(
        chatId,
        `🌿 **Diff**\n\`\`\`diff\n${truncate(diff, 12_000)}\n\`\`\``,
      );
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not read the diff: ${errorText(error)}`,
      );
    }
  }

  private getWorkspace(conversation: AppConversation): RemoteWorkspace {
    const workingDir =
      conversation.workspace?.working_dir || getAgentServerWorkingDir();
    return new RemoteWorkspace(
      getAgentServerClientOptions({
        conversationUrl: conversation.conversation_url,
        sessionApiKey: conversation.session_api_key,
        workingDir,
      }),
    );
  }

  private async sendTyping(chatId: number): Promise<void> {
    await this.call(this.token!, "sendChatAction", {
      chat_id: String(chatId),
      action: "typing",
    }).catch(() => undefined);
  }

  private async handleAskAnswer(chatId: number, data: string): Promise<void> {
    const [askId, indexRaw] = data.slice("ask:".length).split(":");
    const optionIndex = Number.parseInt(indexRaw ?? "", 10);
    if (!askId || !Number.isInteger(optionIndex) || optionIndex < 0) {
      await this.sendText(chatId, "⚠️ This answer button is no longer valid.");
      return;
    }
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation is attached to this chat.");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      await AgentServerConversationService.answerAskUser(
        conversation.id,
        askId,
        { optionIndex },
        {
          conversationUrl: conversation.conversation_url,
          sessionApiKey: conversation.session_api_key,
        },
      );
      await this.sendText(chatId, "✅ Answer sent.");
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not send the answer: ${errorText(error)}`,
      );
    }
  }

  private isAskUserAction(value: unknown): value is {
    question: string;
    options: { label: string; consequence?: string }[];
    recommended?: number | null;
  } {
    if (!value || typeof value !== "object") return false;
    const action = value as Record<string, unknown>;
    return (
      (action.kind === "AskUserAction" ||
        action.kind === "AskUserForConversationAction") &&
      typeof action.question === "string" &&
      Array.isArray(action.options)
    );
  }

  private async sendAskUser(
    chatId: number,
    askId: string,
    action: {
      question: string;
      options: { label: string; consequence?: string }[];
      recommended?: number | null;
    },
  ): Promise<void> {
    const rows = action.options
      .map((option, index) => {
        const label = option.label || `Option ${index + 1}`;
        return [
          {
            text: `${index + 1}. ${label}`.slice(0, 60),
            callback_data: `ask:${askId}:${index}`,
          },
        ];
      })
      .filter((row) => row[0].callback_data.length <= 64);
    const lines = action.options.map(
      (option, index) =>
        `${index + 1}. **${option.label || `Option ${index + 1}`}**${
          action.recommended === index ? " ✅" : ""
        }${option.consequence ? `\n   ${option.consequence}` : ""}`,
    );
    await this.sendText(
      chatId,
      [
        `❓ **${action.question}**`,
        "",
        ...lines,
        "",
        "Choose a button, or send your answer as a message.",
        "اختر زراً، أو أرسل إجابتك كرسالة.",
      ].join("\n"),
      { inline_keyboard: rows },
    );
  }

  private async handleVerbose(chatId: number, args: string): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(chatId, "No conversation yet.");
      return;
    }
    const mode = args.trim().toLowerCase();
    session.verbose =
      mode === "on" ? true : mode === "off" ? false : !session.verbose;
    setSession(chatId, session);
    await this.sendText(
      chatId,
      `🔧 Tool-call progress: **${session.verbose ? "on" : "off"}**`,
    );
  }

  private async handleFile(chatId: number, path: string): Promise<void> {
    const session = getSession(chatId);
    if (!session) {
      await this.sendText(
        chatId,
        "No conversation yet. Send a task first, then use /file <path>.",
      );
      return;
    }
    if (!path) {
      await this.sendText(chatId, "Usage: /file <path>");
      return;
    }
    try {
      const conversation = await this.getConversation(session.conversationId);
      const workingDir =
        conversation.workspace?.working_dir || getAgentServerWorkingDir();
      const workspace = new RemoteWorkspace(
        getAgentServerClientOptions({
          conversationUrl: conversation.conversation_url,
          sessionApiKey: conversation.session_api_key,
          workingDir,
        }),
      );
      const blob = await workspace.downloadAsBlob(path);
      if (blob.size > MAX_DOWNLOAD_BYTES) {
        throw new Error("File is larger than the 20 MB Telegram limit.");
      }
      const fileName = path.split(/[\\/]/).pop() || "file";
      await this.sendDocument(chatId, blob, fileName, `📄 ${path}`);
    } catch (error) {
      await this.sendText(
        chatId,
        `⚠️ Could not send file: ${errorText(error)}`,
      );
    }
  }

  private async handleTask(chatId: number, text: string): Promise<void> {
    await this.sendTyping(chatId);
    try {
      const session = getSession(chatId);
      if (!session) {
        await this.createSession(chatId, text);
        return;
      }
      await this.sendToConversation(chatId, session, text);
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        await this.sendQuotaLimit(chatId);
        return;
      }
      await this.sendText(
        chatId,
        `⚠️ Could not send the message: ${errorText(error)}\nUse /new to start a fresh conversation.`,
      );
    }
  }

  private async createSession(
    chatId: number,
    initialText?: string,
  ): Promise<TelegramMobileSession> {
    const quotaOperationId = newQuotaOperationId();
    const reservation = await reserveQuota("create", quotaOperationId);
    if (!reservation.ok) {
      throw reservation.reason === "unavailable"
        ? new QuotaUnavailableError("create")
        : new QuotaExceededError(
            "create",
            "The daily creation limit is reached. It resets automatically.",
          );
    }

    let conversationId: string;
    try {
      const task = await this.createConversation(initialText);
      conversationId = await this.waitForConversation(task);
    } catch (error) {
      await releaseQuota("create", quotaOperationId).catch(() => undefined);
      throw error;
    }
    await commitQuota("create", quotaOperationId).catch(() => undefined);
    const conversation = await this.getConversation(conversationId);
    const baseline = await this.baselineConversation(conversation);
    const session: TelegramMobileSession = {
      conversationId,
      title: conversation.title,
      lastTimestamp: baseline.lastTimestamp,
      seenIds: baseline.seenIds,
      pendingEchoes: initialText
        ? [{ text: initialText.trim(), at: Date.now() }]
        : [],
      lastList: [],
      verbose: false,
      lastPrompt: initialText?.trim() ?? null,
    };
    setSession(chatId, session);
    this.emit({
      conversationId,
      conversationTitle: conversation.title,
    });
    this.startWatcher(chatId);
    if (initialText) {
      await this.sendText(
        chatId,
        `🆕 **${conversationLabel(conversation)}**\n\`${conversationId}\`\n\nWorking on it… / جارٍ العمل…`,
        keyboard(),
      );
    }
    return session;
  }

  private async sendToConversation(
    chatId: number,
    session: TelegramMobileSession,
    text: string,
  ): Promise<void> {
    const withEcho: TelegramMobileSession = {
      ...session,
      lastPrompt: text.trim(),
      pendingEchoes: [
        ...session.pendingEchoes.slice(-19),
        { text: text.trim(), at: Date.now() },
      ],
    };
    setSession(chatId, withEcho);
    try {
      await AgentServerConversationService.sendMessage(session.conversationId, {
        role: "user",
        content: [{ type: "text", text }],
      });
    } catch (error) {
      setSession(chatId, {
        ...withEcho,
        pendingEchoes: withEcho.pendingEchoes.filter(
          (echo) => echo.text !== text.trim(),
        ),
      });
      throw error;
    }
  }

  private async handleUploadedFile(
    chatId: number,
    message: TelegramMessage,
    caption: string,
  ): Promise<void> {
    const file = message.document ?? message.photo?.at(-1);
    if (!file) return;
    await this.sendTyping(chatId);
    try {
      const session = getSession(chatId) ?? (await this.createSession(chatId));
      const conversation = await this.getConversation(session.conversationId);
      const blob = await this.downloadTelegramFile(file.file_id);
      if (blob.size > MAX_DOWNLOAD_BYTES) {
        throw new Error("File is larger than the 20 MB Telegram limit.");
      }
      const fileName =
        file.file_name ||
        (message.photo ? `photo-${Date.now()}.jpg` : "telegram-file");
      const uploaded = await uploadFilesToConversation(
        conversation.id,
        [new File([blob], fileName, { type: file.mime_type || blob.type })],
        conversation,
      );
      const path = uploaded.uploaded_files[0];
      if (!path) {
        throw new Error(
          uploaded.skipped_files[0]?.reason || "The upload was skipped.",
        );
      }
      const prompt = caption
        ? `${caption}\n\nFile uploaded to ${path}`
        : `The user uploaded a file to ${path}. Inspect it and continue.`;
      await this.sendToConversation(chatId, session, prompt);
      await this.sendText(
        chatId,
        `📎 Uploaded \`${path}\` to the conversation.`,
      );
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        await this.sendQuotaLimit(chatId);
        return;
      }
      await this.sendText(
        chatId,
        `⚠️ Could not upload the file: ${errorText(error)}`,
      );
    }
  }

  private async sendQuotaLimit(chatId: number): Promise<void> {
    await this.sendText(
      chatId,
      "⚠️ Daily creation limit reached. It resets automatically.\n⚠️ تم الوصول إلى الحد اليومي للإنشاء. سيتجدد تلقائياً.",
    );
  }

  private async downloadTelegramFile(fileId: string): Promise<Blob> {
    const file = await this.call<TelegramFileInfo>(this.token!, "getFile", {
      file_id: fileId,
    });
    if (!file.file_path)
      throw new Error("Telegram did not return a file path.");
    const response = await fetch(
      `${TELEGRAM_API}/file/bot${this.token!}/${file.file_path}`,
    );
    if (!response.ok) {
      throw new Error(
        `Telegram file download returned HTTP ${response.status}.`,
      );
    }
    return response.blob();
  }

  private async createConversation(
    initialUserMsg?: string,
  ): Promise<
    Awaited<
      ReturnType<typeof AgentServerConversationService.createConversation>
    >
  > {
    const options: CreateConversationOptions = {};
    if (initialUserMsg?.trim()) options.initialUserMsg = initialUserMsg;
    if (getActiveBackend().backend.kind === "local") {
      const profiles = await AgentProfilesService.listProfiles();
      const activeId = profiles.active_agent_profile_id;
      if (!activeId) {
        throw new Error(
          "No active agent profile. Choose one in Settings → Agent profiles.",
        );
      }
      const profile = profiles.profiles?.find((entry) => entry.id === activeId);
      options.agentProfileId = activeId;
      options.agentProfileKind = profile?.agent_kind;
      if (profile?.agent_kind === "openhands") {
        options.agentLlmProfileRef = profile.llm_profile_ref ?? null;
      }
    }
    return AgentServerConversationService.createConversation(options);
  }

  private async waitForConversation(
    task: Awaited<
      ReturnType<typeof AgentServerConversationService.createConversation>
    >,
  ): Promise<string> {
    if (task.app_conversation_id) return task.app_conversation_id;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const latest = await AgentServerConversationService.getStartTask(task.id);
      if (latest?.status === "ERROR") {
        throw new Error(latest.detail || "Conversation creation failed.");
      }
      if (latest?.app_conversation_id) return latest.app_conversation_id;
      await sleep(1_500);
    }
    throw new Error("Timed out waiting for the conversation to start.");
  }

  private async getConversation(
    conversationId: string,
  ): Promise<AppConversation> {
    const [conversation] =
      await AgentServerConversationService.batchGetAppConversations([
        conversationId,
      ]);
    if (!conversation) {
      throw new Error(`Conversation ${conversationId} was not found.`);
    }
    return conversation;
  }

  private async fetchEvents(
    conversation: AppConversation,
  ): Promise<Awaited<ReturnType<typeof EventService.searchEvents>>["items"]> {
    const page = await EventService.searchEvents(
      conversation.id,
      conversation.conversation_url,
      conversation.session_api_key,
      {
        limit: 40,
        sortOrder: "TIMESTAMP_DESC",
        excludeFullState: true,
      },
    );
    return Array.isArray(page.items) ? page.items : [];
  }

  private async baselineConversation(
    conversation: AppConversation,
  ): Promise<{ lastTimestamp: string; seenIds: string[] }> {
    const events = await this.fetchEvents(conversation).catch(() => []);
    return {
      lastTimestamp: events[0]?.timestamp ?? new Date().toISOString(),
      seenIds: events
        .map((event) => (typeof event.id === "string" ? event.id : ""))
        .filter(Boolean),
    };
  }

  private startWatcher(chatId: number): void {
    if (this.stopped || this.watchers.has(chatId)) return;
    const watcher: Watcher = {
      failures: 0,
      conversation: null,
      fetchedAt: 0,
    };
    this.watchers.set(chatId, watcher);
    void this.watchConversation(chatId, watcher);
  }

  private stopWatcher(chatId: number): void {
    this.watchers.delete(chatId);
  }

  private async watchConversation(
    chatId: number,
    watcher: Watcher,
  ): Promise<void> {
    while (!this.stopped && this.watchers.get(chatId) === watcher) {
      try {
        await this.pollConversation(chatId, watcher);
        Object.assign(watcher, { failures: 0 });
      } catch (error) {
        const failures = watcher.failures + 1;
        Object.assign(watcher, { failures, conversation: null });
        if (failures >= 3) {
          this.watchers.delete(chatId);
          await this.sendText(
            chatId,
            `⚠️ Could not read conversation updates: ${errorText(error)}\nUse /current or /new.`,
          ).catch(() => undefined);
          break;
        }
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }

  private async pollConversation(
    chatId: number,
    watcher: Watcher,
  ): Promise<void> {
    let session = getSession(chatId);
    if (!session) return;
    if (
      !watcher.conversation ||
      Date.now() - watcher.fetchedAt > 30_000 ||
      watcher.conversation.id !== session.conversationId
    ) {
      Object.assign(watcher, {
        conversation: await this.getConversation(session.conversationId),
        fetchedAt: Date.now(),
      });
    }
    const conversation = watcher.conversation;
    if (!conversation) throw new Error("Conversation runtime is unavailable.");
    const events = await this.fetchEvents(conversation);
    const chronological = [...events].reverse();
    let changed = false;

    for (const event of chronological) {
      if (!this.isNewEvent(session, event)) continue;
      session = this.markSeen(session, event);
      changed = true;

      if (isMessageEvent(event)) {
        const text = messageEventText(event).trim();
        if (!text) continue;
        if (event.source === "user") {
          const echo = this.consumeEcho(session, text);
          session = echo.session;
          if (echo.consumed) continue;
          await this.sendText(chatId, `👤 ${text}`);
        } else if (event.source === "agent") {
          await this.sendText(chatId, `🤖 ${text}`);
        }
      } else if (isActionEvent(event)) {
        if (this.isAskUserAction(event.action)) {
          if (event.id) {
            await this.sendAskUser(chatId, event.id, event.action);
          }
        } else if (session.verbose) {
          await this.sendText(chatId, `🔧 \`${event.tool_name}\``);
        }
      } else if (isAgentErrorEvent(event)) {
        await this.sendText(
          chatId,
          `⚠️ **${event.tool_name}**\n${event.error}`,
        );
      }
    }

    if (changed) {
      session = { ...session, title: conversation.title };
      setSession(chatId, session);
      this.emit({
        conversationId: conversation.id,
        conversationTitle: conversation.title,
      });
    }
  }

  private isNewEvent(
    session: TelegramMobileSession,
    event: { id?: string; timestamp?: string },
  ): boolean {
    if (event.id && session.seenIds.includes(event.id)) return false;
    if (!event.timestamp) return true;
    const timestamp = Date.parse(event.timestamp);
    if (!Number.isFinite(timestamp)) return true;
    const last = session.lastTimestamp
      ? Date.parse(session.lastTimestamp)
      : Number.NEGATIVE_INFINITY;
    return !Number.isFinite(last) || timestamp >= last;
  }

  private markSeen(
    session: TelegramMobileSession,
    event: { id?: string; timestamp?: string },
  ): TelegramMobileSession {
    let lastTimestamp = session.lastTimestamp;
    if (event.timestamp) {
      const timestamp = Date.parse(event.timestamp);
      const last = session.lastTimestamp
        ? Date.parse(session.lastTimestamp)
        : Number.NEGATIVE_INFINITY;
      if (Number.isFinite(timestamp) && timestamp >= last) {
        lastTimestamp = event.timestamp;
      }
    }
    return {
      ...session,
      seenIds: event.id
        ? [...session.seenIds, event.id].slice(-200)
        : session.seenIds,
      lastTimestamp,
    };
  }

  private consumeEcho(
    session: TelegramMobileSession,
    text: string,
  ): { consumed: boolean; session: TelegramMobileSession } {
    const now = Date.now();
    const pendingEchoes = session.pendingEchoes.filter(
      (echo) => now - echo.at < 120_000,
    );
    const normalized = text.trim();
    const index = pendingEchoes.findIndex((echo) => echo.text === normalized);
    if (index < 0) {
      return { consumed: false, session: { ...session, pendingEchoes } };
    }
    return {
      consumed: true,
      session: {
        ...session,
        pendingEchoes: pendingEchoes.filter((_, i) => i !== index),
      },
    };
  }

  private async sendText(
    chatId: number,
    text: string,
    replyMarkup?: ReturnType<typeof keyboard>,
  ): Promise<void> {
    const chunks = splitTelegramText(text);
    for (let index = 0; index < chunks.length; index += 1) {
      const params: Record<string, string> = {
        chat_id: String(chatId),
        text: toTelegramHtml(chunks[index]),
        parse_mode: "HTML",
        disable_web_page_preview: "true",
      };
      if (index === 0 && replyMarkup) {
        params.reply_markup = JSON.stringify(replyMarkup);
      }
      try {
        await this.call(this.token!, "sendMessage", params);
      } catch {
        await this.call(this.token!, "sendMessage", {
          chat_id: String(chatId),
          text: chunks[index],
          disable_web_page_preview: "true",
        });
      }
      if (index < chunks.length - 1) await sleep(250);
    }
  }

  private async sendDocument(
    chatId: number,
    blob: Blob,
    fileName: string,
    caption: string,
  ): Promise<void> {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("document", blob, fileName);
    form.append("caption", caption.slice(0, 1024));
    const response = await fetch(
      `${TELEGRAM_API}/bot${this.token!}/sendDocument`,
      { method: "POST", body: form },
    );
    await this.readResponse<unknown>(response);
  }
}

export const telegramMobileReceiver = new TelegramMobileReceiver();
