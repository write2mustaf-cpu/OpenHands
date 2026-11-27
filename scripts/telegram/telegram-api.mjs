import { readFile } from "node:fs/promises";
import { basename } from "node:path";

import { DEFAULT_TELEGRAM_API_BASE } from "./constants.mjs";

export class TelegramApiError extends Error {
  constructor(message, { method, status = 0, retryAfter = 0, description = "" } = {}) {
    super(message);
    this.name = "TelegramApiError";
    this.method = method;
    this.status = status;
    this.retryAfter = retryAfter;
    this.description = description;
  }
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

function requestSignal(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeout]);
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason ?? new Error("aborted"));
  signal.addEventListener("abort", abort, { once: true });
  timeout.addEventListener("abort", () => controller.abort(timeout.reason), {
    once: true,
  });
  return controller.signal;
}

/**
 * Thin Telegram Bot API client with bounded retries, 429 handling, and
 * multipart uploads. The token is held in a private field and is never logged.
 */
export class TelegramApi {
  constructor({
    token,
    baseUrl = DEFAULT_TELEGRAM_API_BASE,
    fetchImpl = globalThis.fetch,
    logger = null,
    requestTimeoutMs = 35_000,
    maxRetries = 2,
  }) {
    this.token = token;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.fetchImpl = fetchImpl;
    this.logger = logger;
    this.requestTimeoutMs = requestTimeoutMs;
    this.maxRetries = maxRetries;
  }

  setToken(token) {
    this.token = token;
  }

  getTokenPrefix() {
    return this.token ? `${this.token.split(":")[0]}:…` : "(none)";
  }

  async call(method, payload = {}, options = {}) {
    if (!this.token) {
      throw new TelegramApiError("Telegram bot token is not configured", {
        method,
        status: 401,
      });
    }
    const retries = options.retries ?? this.maxRetries;
    const timeoutMs = options.timeoutMs ?? this.requestTimeoutMs;
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const response = await this.fetchImpl(
          `${this.baseUrl}/bot${this.token}/${method}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
            signal: requestSignal(options.signal, timeoutMs),
          },
        );
        const data = await response.json().catch(() => ({}));
        if (data?.ok) return data.result;

        const retryAfter = Number(data?.parameters?.retry_after ?? 0);
        const description = String(data?.description ?? response.statusText ?? "");
        lastError = new TelegramApiError(
          `Telegram ${method} failed: ${description || `HTTP ${response.status}`}`,
          { method, status: response.status, retryAfter, description },
        );

        if (response.status === 429 && attempt < retries) {
          this.logger?.warn("telegram.api.rate-limited", {
            method,
            retryAfter,
          });
          await sleep(Math.max(1000, retryAfter * 1000), options.signal);
          continue;
        }
        if (response.status >= 500 && attempt < retries) {
          await sleep(750 * 2 ** attempt, options.signal);
          continue;
        }
        throw lastError;
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        if (error instanceof TelegramApiError) throw error;
        lastError = new TelegramApiError(
          `Telegram ${method} network error: ${error instanceof Error ? error.message : String(error)}`,
          { method },
        );
        if (attempt < retries) {
          await sleep(750 * 2 ** attempt, options.signal);
          continue;
        }
        throw lastError;
      }
    }
    throw lastError;
  }

  getMe(options = {}) {
    return this.call("getMe", {}, options);
  }

  getWebhookInfo(options = {}) {
    return this.call("getWebhookInfo", {}, options);
  }

  getFile(fileId, options = {}) {
    return this.call("getFile", { file_id: fileId }, options);
  }

  async downloadFile(filePath, options = {}) {
    if (!this.token) {
      throw new TelegramApiError("Telegram bot token is not configured", {
        method: "downloadFile",
        status: 401,
      });
    }
    const response = await this.fetchImpl(
      `${this.baseUrl}/file/bot${this.token}/${filePath}`,
      { signal: requestSignal(options.signal, 120_000) },
    );
    if (!response.ok) {
      throw new TelegramApiError(
        `Telegram file download failed (${response.status})`,
        { method: "downloadFile", status: response.status },
      );
    }
    return Buffer.from(await response.arrayBuffer());
  }

  deleteWebhook(options = {}) {
    return this.call("deleteWebhook", { drop_pending_updates: false }, options);
  }

  getUpdates({ offset = 0, timeout = 25 } = {}, options = {}) {
    return this.call(
      "getUpdates",
      {
        offset,
        timeout,
        allowed_updates: ["message", "callback_query"],
      },
      { ...options, timeoutMs: (timeout + 10) * 1000 },
    );
  }

  sendMessage(payload, options = {}) {
    return this.call("sendMessage", payload, options);
  }

  editMessageText(payload, options = {}) {
    return this.call("editMessageText", payload, options);
  }

  deleteMessage(payload, options = {}) {
    return this.call("deleteMessage", payload, options);
  }

  answerCallbackQuery(payload, options = {}) {
    return this.call("answerCallbackQuery", payload, options);
  }

  sendChatAction(payload, options = {}) {
    return this.call("sendChatAction", payload, options);
  }

  setMyCommands(payload, options = {}) {
    return this.call("setMyCommands", payload, options);
  }

  async sendDocument({ chatId, filePath, caption = "" }, options = {}) {
    const bytes = await readFile(filePath);
    const filename = basename(filePath).replace(/[^\w.\-() ]+/g, "_") || "file";
    return this.callMultipart(
      "sendDocument",
      () => {
        const form = new FormData();
        form.append("chat_id", String(chatId));
        if (caption) {
          form.append("caption", caption.slice(0, 1000));
          form.append("parse_mode", "HTML");
        }
        form.append("document", new Blob([bytes]), filename);
        return form;
      },
      options,
    );
  }

  async sendPhoto({ chatId, filePath, caption = "" }, options = {}) {
    const bytes = await readFile(filePath);
    const filename =
      basename(filePath).replace(/[^\w.\-() ]+/g, "_") || "image.png";
    return this.callMultipart(
      "sendPhoto",
      () => {
        const form = new FormData();
        form.append("chat_id", String(chatId));
        if (caption) {
          form.append("caption", caption.slice(0, 1000));
          form.append("parse_mode", "HTML");
        }
        form.append("photo", new Blob([bytes]), filename);
        return form;
      },
      options,
    );
  }

  async callMultipart(method, makeForm, options = {}) {
    if (!this.token) {
      throw new TelegramApiError("Telegram bot token is not configured", {
        method,
        status: 401,
      });
    }
    const retries = options.retries ?? this.maxRetries;
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const response = await this.fetchImpl(
          `${this.baseUrl}/bot${this.token}/${method}`,
          {
            method: "POST",
            body: makeForm(),
            signal: requestSignal(
              options.signal,
              options.timeoutMs ?? 120_000,
            ),
          },
        );
        const data = await response.json().catch(() => ({}));
        if (data?.ok) return data.result;
        const description = String(data?.description ?? response.statusText ?? "");
        lastError = new TelegramApiError(
          `Telegram ${method} failed: ${description || `HTTP ${response.status}`}`,
          { method, status: response.status, description },
        );
        if (response.status === 429 && attempt < retries) {
          await sleep(
            Math.max(1000, Number(data?.parameters?.retry_after ?? 1) * 1000),
            options.signal,
          );
          continue;
        }
        if (response.status >= 500 && attempt < retries) {
          await sleep(750 * 2 ** attempt, options.signal);
          continue;
        }
        throw lastError;
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        if (error instanceof TelegramApiError) throw error;
        lastError = new TelegramApiError(
          `Telegram ${method} network error: ${error instanceof Error ? error.message : String(error)}`,
          { method },
        );
        if (attempt < retries) {
          await sleep(750 * 2 ** attempt, options.signal);
          continue;
        }
        throw lastError;
      }
    }
    throw lastError;
  }
}
