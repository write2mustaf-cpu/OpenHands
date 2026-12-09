import { isAbsolute, resolve } from "node:path";
import { WebSocketServer } from "ws";
import { AndroidPreviewSession } from "./android-session.mjs";
import { WebPreviewSession } from "./web-session.mjs";
import {
  PREVIEW_BASE_PATH,
  PreviewError,
  detectPreviewProject,
  isDirectory,
} from "./project-utils.mjs";

const MAX_SESSIONS = 8;
const MAX_BODY_BYTES = 1_000_000;

function sendJson(res, status, payload) {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new PreviewError("body_too_large", "حجم الطلب كبير جداً."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(
          new PreviewError("invalid_json", `JSON غير صالح: ${error.message}`),
        );
      }
    });
    req.on("error", reject);
  });
}

export function normalizeProjectDir(projectDir) {
  const trimmed = String(projectDir ?? "").trim();
  if (!trimmed) return "";
  if (isAbsolute(trimmed)) return resolve(trimmed);
  const root = process.env.PREVIEW_WORKSPACE_ROOT?.trim() || "/";
  return resolve(root, trimmed);
}

function stripBasePath(pathname, basePath) {
  if (basePath && pathname === basePath) return "/";
  if (basePath && pathname.startsWith(`${basePath}/`)) {
    return pathname.slice(basePath.length);
  }
  return pathname;
}

export function createPreviewService({
  basePath = PREVIEW_BASE_PATH,
  logger = console,
} = {}) {
  const sessions = new Map();
  const wss = new WebSocketServer({ noServer: true });
  let disposed = false;

  const log = (message) => logger.info?.(`[preview] ${message}`);

  async function evictIfNeeded(exceptId) {
    if (sessions.size < MAX_SESSIONS) return;
    const candidates = [...sessions.values()]
      .filter((session) => session.id !== exceptId)
      .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
    const oldest = candidates[0];
    if (oldest) {
      sessions.delete(oldest.id);
      await oldest.stop();
    }
  }

  async function createSession({ conversationId, projectDir, mode = null }) {
    if (!conversationId || typeof conversationId !== "string") {
      throw new PreviewError("missing_conversation", "معرّف المحادثة مطلوب.");
    }
    if (!projectDir || typeof projectDir !== "string") {
      throw new PreviewError("missing_project", "مسار مشروع المحادثة مطلوب.");
    }
    projectDir = normalizeProjectDir(projectDir);
    if (!projectDir || !(await isDirectory(projectDir))) {
      throw new PreviewError(
        "project_not_found",
        `مسار المشروع غير موجود: ${projectDir || "(فارغ)"}`,
      );
    }
    const existing = sessions.get(conversationId);
    if (existing) {
      const modeMatches = !mode || existing.mode === mode;
      if (existing.projectDir === projectDir && modeMatches) {
        existing.lastActiveAt = Date.now();
        return existing;
      }
      // A conversation can switch repositories, workspaces or preview modes.
      // Rebuild the session so the preview never serves the previous target.
      sessions.delete(conversationId);
      await existing.stop();
    }

    let selectedMode = mode;
    try {
      const detected = await detectPreviewProject(projectDir);
      selectedMode = selectedMode ?? detected.mode;
    } catch (error) {
      if (!(error instanceof PreviewError)) throw error;
      selectedMode = selectedMode ?? "web";
    }

    await evictIfNeeded(conversationId);
    const Session =
      selectedMode === "android" ? AndroidPreviewSession : WebPreviewSession;
    const session = new Session({
      id: conversationId,
      projectDir,
      requestedMode: mode,
      logger,
    });
    sessions.set(conversationId, session);
    log(`session ${conversationId} starting in ${selectedMode} mode`);
    void session.start();
    return session;
  }

  function getSession(id) {
    const session = sessions.get(id);
    if (session) session.lastActiveAt = Date.now();
    return session;
  }

  async function handleRequest(req, res, pathname) {
    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return true;
    }

    if (pathname === "/health" && req.method === "GET") {
      sendJson(res, 200, {
        ok: true,
        basePath,
        sessions: sessions.size,
        modes: ["web", "android"],
      });
      return true;
    }

    if (pathname === "/sessions" && req.method === "GET") {
      sendJson(res, 200, {
        sessions: [...sessions.values()].map((session) => session.getState()),
      });
      return true;
    }

    if (pathname === "/sessions" && req.method === "POST") {
      const body = await readJson(req);
      const session = await createSession({
        conversationId: body.conversationId,
        projectDir: body.projectDir,
        mode: body.mode === "android" ? "android" : body.mode === "web" ? "web" : null,
      });
      sendJson(res, 202, session.getState());
      return true;
    }

    const match = pathname.match(/^\/sessions\/([^/]+)(?:\/([^/]+))?$/);
    if (!match) return false;
    const session = getSession(decodeURIComponent(match[1]));
    const action = match[2] ?? null;
    if (!session) {
      sendJson(res, 404, {
        error: { code: "session_not_found", message: "المعاينة غير موجودة." },
      });
      return true;
    }

    if (req.method === "GET" && !action) {
      sendJson(res, 200, session.getState());
      return true;
    }
    if (req.method === "DELETE" && !action) {
      sessions.delete(session.id);
      await session.stop();
      sendJson(res, 200, { ok: true });
      return true;
    }
    if (req.method === "GET" && action === "logs") {
      sendJson(res, 200, { logs: session.getState().logs });
      return true;
    }
    if (req.method === "GET" && action === "screenshot") {
      const screenshot = await session.screenshot();
      sendJson(res, 200, screenshot);
      return true;
    }
    if (req.method === "POST" && action === "restart") {
      await session.restart();
      sendJson(res, 200, session.getState());
      return true;
    }
    if (req.method === "POST" && action === "reload") {
      await session.reload();
      sendJson(res, 200, session.getState());
      return true;
    }
    if (req.method === "POST" && action === "navigate") {
      const body = await readJson(req);
      await session.navigate(String(body.url ?? ""));
      sendJson(res, 200, session.getState());
      return true;
    }
    if (req.method === "POST" && action === "input") {
      const body = await readJson(req);
      await session.handleInput(body.event ?? body);
      sendJson(res, 200, { ok: true });
      return true;
    }

    sendJson(res, 405, {
      error: { code: "method_not_allowed", message: "العملية غير مدعومة." },
    });
    return true;
  }

  async function handleHttp(req, res) {
    if (disposed) return false;
    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = stripBasePath(url.pathname, basePath);
    if (
      pathname !== "/health" &&
      pathname !== "/sessions" &&
      !pathname.startsWith("/sessions/")
    ) {
      return false;
    }
    try {
      return await handleRequest(req, res, pathname);
    } catch (error) {
      const previewError =
        error instanceof PreviewError
          ? error
          : new PreviewError("preview_failed", error?.message ?? String(error));
      log(`request failed: ${previewError.code}: ${previewError.message}`);
      sendJson(res, previewError.code === "session_not_found" ? 404 : 400, {
        error: {
          code: previewError.code,
          message: previewError.message,
          details: previewError.details,
        },
      });
      return true;
    }
  }

  function handleUpgrade(req, socket, head) {
    if (disposed) return false;
    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = stripBasePath(url.pathname, basePath);
    const match = pathname.match(/^\/sessions\/([^/]+)\/stream$/);
    if (!match) return false;
    const session = sessions.get(decodeURIComponent(match[1]));
    if (!session) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return true;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      session.attach(ws);
    });
    return true;
  }

  async function dispose() {
    disposed = true;
    for (const session of sessions.values()) {
      await session.stop();
    }
    sessions.clear();
    for (const ws of wss.clients) {
      try {
        ws.close(1001, "preview server stopped");
      } catch {
        // Already closed.
      }
    }
    wss.close();
  }

  return {
    basePath,
    handleHttp,
    handleUpgrade,
    dispose,
    createSession,
    getSession,
    get sessions() {
      return sessions;
    },
  };
}
