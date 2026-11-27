import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { isAbsolute } from "node:path";

import { SERVICE_VERSION, SUPPORT, TOKEN_PATTERN } from "./constants.mjs";

const MAX_BODY_BYTES = 1024 * 1024;
const TICKET_TTL_MS = 60_000;
const LOOPBACK_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left ?? ""));
  const b = Buffer.from(String(right ?? ""));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "payload_too_large", "Request body is too large");
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HttpError(400, "invalid_json", "Request body must be a JSON object");
  }
  return parsed;
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && LOOPBACK_ORIGIN.test(origin)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader(
      "access-control-allow-headers",
      "content-type, x-session-api-key",
    );
    res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("access-control-max-age", "600");
  }
}

function normalizeError(error) {
  if (error instanceof HttpError) return error;
  if (error?.message === "invalid-token-format") {
    return new HttpError(
      400,
      "invalid_token_format",
      "That does not look like a Telegram bot token",
    );
  }
  if (error?.status === 401 || error?.status === 404) {
    return new HttpError(400, "invalid_token", "Telegram rejected the bot token");
  }
  if (error?.name === "TelegramApiError") {
    return new HttpError(502, "telegram_unreachable", error.message);
  }
  return new HttpError(
    500,
    "internal_error",
    error instanceof Error ? error.message : String(error),
  );
}

/**
 * Loopback control API consumed by the Canvas settings page. Every mutating
 * route requires the stack session key; the Telegram token is never returned.
 */
export function createControlServer({
  engine,
  store,
  hub,
  sessionApiKey = "",
  logger = null,
}) {
  const tickets = new Map();

  function requireAuth(req) {
    if (!sessionApiKey) {
      throw new HttpError(
        503,
        "control_disabled",
        "Telegram control requires a session API key",
      );
    }
    const header = req.headers["x-session-api-key"];
    if (!header || !safeEqual(header, sessionApiKey)) {
      throw new HttpError(401, "unauthorized", "Invalid session API key");
    }
  }

  function pruneTickets() {
    const now = Date.now();
    for (const [ticket, expiresAt] of tickets) {
      if (expiresAt <= now) tickets.delete(ticket);
    }
  }

  function openStream(req, res, url) {
    const ticket = url.searchParams.get("ticket") ?? "";
    const expiresAt = tickets.get(ticket);
    if (!expiresAt || expiresAt <= Date.now()) {
      tickets.delete(ticket);
      sendJson(res, 401, {
        error: { code: "invalid_ticket", message: "Invalid or expired stream ticket" },
      });
      return;
    }
    tickets.delete(ticket);

    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write(`event: state\ndata: ${JSON.stringify(engine.getState())}\n\n`);

    let flushTimer = null;
    let dirty = false;
    const flush = () => {
      if (!dirty) return;
      dirty = false;
      try {
        res.write(`event: state\ndata: ${JSON.stringify(engine.getState())}\n\n`);
      } catch {
        // The close handler removes the listener.
      }
    };
    const listener = () => {
      dirty = true;
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flush();
      }, 250);
    };
    hub.subscribe(listener);
    const keepAlive = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch {
        // ignore
      }
    }, 20_000);
    const cleanup = () => {
      clearInterval(keepAlive);
      if (flushTimer) clearTimeout(flushTimer);
      hub.unsubscribe(listener);
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
  }

  const connections = new Set();
  const server = createServer(async (req, res) => {
    setCors(req, res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;

    try {
      if (req.method === "GET" && path === "/health") {
        sendJson(res, 200, {
          ok: true,
          service: "openhands-agent-canvas-telegram",
          version: SERVICE_VERSION,
          configured: Boolean(store.getSafeConfig().hasToken),
          connection: engine.connection,
        });
        return;
      }

      if (req.method === "GET" && path === "/api/telegram/events") {
        openStream(req, res, url);
        return;
      }

      requireAuth(req);

      if (req.method === "GET" && path === "/api/telegram/state") {
        sendJson(res, 200, engine.getState());
        return;
      }
      if (req.method === "GET" && path === "/api/telegram/tasks") {
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 30));
        sendJson(res, 200, {
          tasks: store.listTasks(limit).map((task) => engine.publicTask(task)),
        });
        return;
      }
      if (req.method === "GET" && path === "/api/telegram/logs") {
        const limit = Math.min(300, Math.max(1, Number(url.searchParams.get("limit")) || 120));
        sendJson(res, 200, { logs: engine.getLogs(limit) });
        return;
      }
      if (req.method === "GET" && path === "/api/telegram/support") {
        sendJson(res, 200, { support: SUPPORT });
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/stream-ticket") {
        pruneTickets();
        const ticket = randomBytes(24).toString("base64url");
        const expiresAt = Date.now() + TICKET_TTL_MS;
        tickets.set(ticket, expiresAt);
        sendJson(res, 200, {
          ticket,
          expiresAt: new Date(expiresAt).toISOString(),
          path: `/api/telegram/events?ticket=${encodeURIComponent(ticket)}`,
        });
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/test") {
        const body = await readJson(req);
        const token = String(body.token ?? "").trim() || store.getToken();
        if (!token) {
          throw new HttpError(400, "token_required", "No Telegram bot token is configured");
        }
        const bot = await engine.testToken(token);
        sendJson(res, 200, { ok: true, bot });
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/token") {
        const body = await readJson(req);
        const token = String(body.token ?? "").trim();
        if (!TOKEN_PATTERN.test(token)) {
          throw new HttpError(
            400,
            "invalid_token_format",
            "That does not look like a Telegram bot token",
          );
        }
        const result = await engine.saveToken(token, {
          connect: body.connect !== false,
        });
        sendJson(res, 200, result);
        return;
      }
      if (req.method === "DELETE" && path === "/api/telegram/token") {
        sendJson(res, 200, await engine.removeToken());
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/connect") {
        sendJson(res, 200, await engine.connect());
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/disconnect") {
        sendJson(res, 200, await engine.disconnect());
        return;
      }
      if (req.method === "PUT" && path === "/api/telegram/config") {
        const body = await readJson(req);
        if (body.defaultWorkspace !== undefined) {
          const workspace = String(body.defaultWorkspace ?? "").trim();
          if (workspace && !isAbsolute(workspace)) {
            throw new HttpError(
              400,
              "invalid_workspace",
              "The default workspace must be an absolute path",
            );
          }
          body.defaultWorkspace = workspace;
        }
        sendJson(res, 200, {
          ok: true,
          config: await engine.updateConfig(body),
        });
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/pairing-code") {
        const body = await readJson(req);
        sendJson(res, 200, {
          ok: true,
          ...(await engine.createPairingCode({
            role: body.role,
            ttlMinutes: body.ttlMinutes,
          })),
        });
        return;
      }
      if (req.method === "POST" && path === "/api/telegram/broadcast") {
        const body = await readJson(req);
        const text = String(body.text ?? "").trim();
        if (!text) {
          throw new HttpError(400, "text_required", "Broadcast text is required");
        }
        const count = await engine.broadcastFromCanvas(text);
        sendJson(res, 200, { ok: true, count });
        return;
      }
      const taskAction = path.match(
        /^\/api\/telegram\/tasks\/([^/]+)\/(cancel|retry)$/,
      );
      if (req.method === "POST" && taskAction) {
        const id = decodeURIComponent(taskAction[1]);
        const action = taskAction[2];
        const result =
          action === "cancel"
            ? await engine.cancelTaskFromCanvas(id)
            : await engine.retryTaskFromCanvas(id);
        sendJson(res, result.ok ? 200 : 404, result);
        return;
      }

      throw new HttpError(404, "not_found", "Unknown Telegram control route");
    } catch (error) {
      const normalized = normalizeError(error);
      if (normalized.status >= 500) {
        logger?.error("telegram.http.failed", {
          path,
          status: normalized.status,
          message: normalized.message,
        });
      }
      sendJson(res, normalized.status, {
        error: { code: normalized.code, message: normalized.message },
      });
    }
  });

  server.on("connection", (socket) => {
    connections.add(socket);
    socket.on("close", () => connections.delete(socket));
  });

  return { server, tickets, connections };
}

/**
 * Tiny fan-out used by SSE. Listeners are called without payloads because the
 * stream re-reads `engine.getState()`; that keeps the wire format consistent
 * and avoids leaking internal task fields.
 */
export function createEventHub() {
  const listeners = new Set();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    unsubscribe(listener) {
      listeners.delete(listener);
    },
    emit() {
      for (const listener of listeners) {
        try {
          listener();
        } catch {
          // A disconnected SSE client must not stop the others.
        }
      }
    },
    get size() {
      return listeners.size;
    },
  };
}
