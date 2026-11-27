import {
  getAgentServerBaseUrl,
  getAgentServerHeaders,
} from "#/api/agent-server-config";
import type {
  TelegramConfig,
  TelegramConfigPatch,
  TelegramPairingCode,
  TelegramState,
  TelegramStreamTicket,
  TelegramTask,
  TelegramTestResult,
} from "./telegram-service.types";

export class TelegramServiceError extends Error {
  readonly status: number;

  readonly code: string;

  constructor(message: string, status = 0, code = "telegram_service_error") {
    super(message);
    this.name = "TelegramServiceError";
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const base = getAgentServerBaseUrl();
  if (!base) {
    throw new TelegramServiceError(
      "No Agent Canvas backend is available.",
      0,
      "no_backend",
    );
  }

  const timeoutSignal =
    typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(60_000)
      : undefined;
  const signal =
    options.signal && timeoutSignal
      ? typeof AbortSignal.any === "function"
        ? AbortSignal.any([options.signal, timeoutSignal])
        : options.signal
      : (options.signal ?? timeoutSignal);

  // Telegram is a sidecar with its own control API, not an Agent Server route.
  let response: Response;
  try {
    // eslint-disable-next-line local/no-direct-agent-server-fetch
    response = await fetch(`${base.replace(/\/$/, "")}/api/telegram${path}`, {
      method: options.method ?? "GET",
      headers: {
        ...getAgentServerHeaders(),
        ...(options.body !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new TelegramServiceError(
        "The Telegram service did not respond in time.",
        0,
        "timeout",
      );
    }
    throw new TelegramServiceError(
      "Could not reach the Telegram service.",
      0,
      "unreachable",
    );
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const payload = data as {
      error?: { code?: string; message?: string };
      detail?: string;
    } | null;
    throw new TelegramServiceError(
      payload?.error?.message ??
        payload?.detail ??
        response.statusText ??
        "Telegram service request failed",
      response.status,
      payload?.error?.code ?? "telegram_service_error",
    );
  }

  return data as T;
}

/**
 * Canvas-side client for the local Telegram sidecar. The sidecar is reached
 * through the stack ingress, so the same session key and backend host as every
 * other Agent Server call apply.
 */
class TelegramService {
  static getState(signal?: AbortSignal) {
    return request<TelegramState>("/state", { signal });
  }

  static testToken(token?: string) {
    return request<TelegramTestResult>("/test", {
      method: "POST",
      body: token ? { token } : {},
    });
  }

  static saveToken(token: string, connect = true) {
    return request<TelegramTestResult & { ok: true }>("/token", {
      method: "POST",
      body: { token, connect },
    });
  }

  static connect() {
    return request<{ ok: true; bot: TelegramTestResult["bot"] }>("/connect", {
      method: "POST",
      body: {},
    });
  }

  static disconnect() {
    return request<{ ok: true }>("/disconnect", {
      method: "POST",
      body: {},
    });
  }

  static removeToken() {
    return request<{ ok: true }>("/token", { method: "DELETE" });
  }

  static updateConfig(patch: TelegramConfigPatch) {
    return request<{ ok: true; config: TelegramConfig }>("/config", {
      method: "PUT",
      body: patch,
    });
  }

  static createPairingCode(role: "user" | "admin" = "user", ttlMinutes = 10) {
    return request<TelegramPairingCode>("/pairing-code", {
      method: "POST",
      body: { role, ttlMinutes },
    });
  }

  static cancelTask(id: string) {
    return request<{ ok: boolean; reason?: string; task: TelegramTask | null }>(
      `/tasks/${encodeURIComponent(id)}/cancel`,
      { method: "POST", body: {} },
    );
  }

  static retryTask(id: string) {
    return request<{ ok: boolean; reason?: string; task: TelegramTask | null }>(
      `/tasks/${encodeURIComponent(id)}/retry`,
      { method: "POST", body: {} },
    );
  }

  static broadcast(text: string) {
    return request<{ ok: true; count: number }>("/broadcast", {
      method: "POST",
      body: { text },
    });
  }

  static createStreamTicket() {
    return request<TelegramStreamTicket>("/stream-ticket", {
      method: "POST",
      body: {},
    });
  }

  static getStreamUrl(ticket: string) {
    const base = getAgentServerBaseUrl();
    if (!base) return null;
    return `${base.replace(/\/$/, "")}/api/telegram/events?ticket=${encodeURIComponent(ticket)}`;
  }
}

export default TelegramService;
