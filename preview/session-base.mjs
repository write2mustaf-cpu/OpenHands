import { PreviewError } from "./project-utils.mjs";

export const PREVIEW_STATUS = {
  idle: "idle",
  starting: "starting",
  ready: "ready",
  error: "error",
  stopped: "stopped",
};

/**
 * Shared state, subscriptions and input validation for browser and Android
 * sessions. Subclasses own the runtime (Chromium/CDP or adb/emulator).
 */
export class BasePreviewSession {
  /**
   * @param {{ id: string, projectDir: string, requestedMode?: "web" | "android" | null, logger?: Console }} options
   */
  constructor({ id, projectDir, requestedMode = null, logger = console }) {
    this.id = id;
    this.projectDir = projectDir;
    this.requestedMode = requestedMode;
    this.logger = logger;
    this.status = PREVIEW_STATUS.idle;
    this.mode = requestedMode;
    this.url = null;
    this.error = null;
    this.logs = [];
    this.viewport = null;
    this.lastFrame = null;
    this.lastFrameAt = null;
    this.startedAt = null;
    this.lastActiveAt = Date.now();
    this.clients = new Set();
    this.startPromise = null;
    this.stopped = false;
    this.watchTimer = null;
    this.reloadTimer = null;
  }

  getState() {
    return {
      id: this.id,
      status: this.status,
      mode: this.mode,
      projectDir: this.projectDir,
      url: this.url,
      error: this.error,
      logs: this.logs.slice(-30),
      viewport: this.viewport,
      startedAt: this.startedAt,
      lastFrameAt: this.lastFrameAt,
    };
  }

  addLog(text) {
    if (!text) return;
    const lines = String(text)
      .split(/\r?\n/)
      .map((line) => line.replace(/\u001b\[[0-9;]*m/g, "").trimEnd())
      .filter(Boolean);
    for (const line of lines) {
      this.logs.push(line);
      if (this.logs.length > 200) this.logs.shift();
      this.broadcast({ type: "log", line, at: Date.now() });
    }
  }

  setStatus(status, { error = null } = {}) {
    this.status = status;
    this.error = error;
    this.broadcast({ type: "state", state: this.getState() });
  }

  fail(error) {
    const previewError =
      error instanceof PreviewError
        ? error
        : new PreviewError("preview_failed", error?.message ?? String(error));
    this.addLog(previewError.message);
    if (previewError.details?.logs) {
      this.addLog(previewError.details.logs);
    }
    this.setStatus(PREVIEW_STATUS.error, {
      error: {
        code: previewError.code,
        message: previewError.message,
        details: previewError.details,
      },
    });
  }

  broadcast(message) {
    const payload = JSON.stringify(message);
    for (const ws of this.clients) {
      if (ws.readyState === 1) {
        try {
          ws.send(payload);
        } catch {
          this.clients.delete(ws);
        }
      }
    }
  }

  attach(ws) {
    this.clients.add(ws);
    this.lastActiveAt = Date.now();
    this.sendSnapshot(ws);
    ws.on("message", (raw) => {
      void this.handleClientMessage(raw);
    });
    ws.on("close", () => {
      this.clients.delete(ws);
    });
    ws.on("error", () => {
      this.clients.delete(ws);
    });
  }

  sendSnapshot(ws) {
    try {
      ws.send(JSON.stringify({ type: "state", state: this.getState() }));
      if (this.lastFrame) {
        ws.send(
          JSON.stringify({
            type: "frame",
            ...this.lastFrame,
            at: this.lastFrameAt,
          }),
        );
      }
    } catch {
      // The client disconnected between attach and snapshot.
    }
  }

  async handleClientMessage(raw) {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (message?.type !== "input" || !message.event) return;
    try {
      await this.handleInput(message.event);
    } catch (error) {
      this.broadcast({
        type: "input_error",
        message: error?.message ?? String(error),
      });
    }
  }

  async start() {
    if (this.startPromise) return this.startPromise;
    this.stopped = false;
    this.startedAt = Date.now();
    this.setStatus(PREVIEW_STATUS.starting);
    this.startPromise = this.prepare()
      .then(() => {
        if (this.stopped) return;
        this.setStatus(PREVIEW_STATUS.ready);
        this.startWatcher();
      })
      .catch((error) => {
        if (this.stopped) return;
        this.fail(error);
        // A build may create the missing target later. Keep watching so the
        // preview recovers without a manual restart.
        this.startWatcher();
      })
      .finally(() => {
        this.startPromise = null;
      });
    return this.startPromise;
  }

  async restart() {
    await this.stopRuntime();
    this.lastFrame = null;
    this.lastFrameAt = null;
    this.logs = [];
    this.error = null;
    this.url = null;
    this.setStatus(PREVIEW_STATUS.idle);
    await this.start();
  }

  async reload() {
    throw new PreviewError(
      "not_supported",
      "إعادة التحميل غير مدعومة لهذه المعاينة.",
    );
  }

  async navigate() {
    throw new PreviewError(
      "not_supported",
      "التنقل غير مدعوم لهذه المعاينة.",
    );
  }

  async screenshot() {
    throw new PreviewError(
      "not_supported",
      "لقطة الشاشة غير مدعومة لهذه المعاينة.",
    );
  }

  async handleInput(event) {
    if (!event || typeof event !== "object") {
      throw new PreviewError("invalid_input", "حدث الإدخال غير صالح.");
    }
    if (this.status !== PREVIEW_STATUS.ready) {
      throw new PreviewError(
        "not_ready",
        "المعاينة ليست جاهزة بعد.",
      );
    }
    this.lastActiveAt = Date.now();
    return this.dispatchInput(event);
  }

  async dispatchInput() {
    throw new PreviewError(
      "not_supported",
      "الإدخال غير مدعوم لهذه المعاينة.",
    );
  }

  async prepare() {
    throw new PreviewError("not_implemented", "لم تُنفّذ المعاينة.");
  }

  async stopRuntime() {
    // Subclasses release their runtime resources here.
  }

  async stop() {
    this.stopped = true;
    if (this.watchTimer) clearInterval(this.watchTimer);
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.watchTimer = null;
    this.reloadTimer = null;
    await this.stopRuntime();
    this.setStatus(PREVIEW_STATUS.stopped);
    for (const ws of this.clients) {
      try {
        ws.close(1001, "preview stopped");
      } catch {
        // Already closed.
      }
    }
    this.clients.clear();
  }

  startWatcher() {
    if (this.watchTimer) return;
    this.watchTimer = setInterval(() => {
      void this.checkForChanges();
    }, 2_000);
    this.watchTimer.unref?.();
  }

  async checkForChanges() {
    // Subclasses can watch their project/runtime artifacts.
  }

  scheduleReload(reason) {
    if (this.status !== PREVIEW_STATUS.ready) return;
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      this.reloadTimer = null;
      this.addLog(`تحديث المعاينة: ${reason}`);
      this.reload().catch((error) => this.fail(error));
    }, 900);
  }
}
