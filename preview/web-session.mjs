import { BasePreviewSession, PREVIEW_STATUS } from "./session-base.mjs";
import {
  PreviewError,
  detectPreviewProject,
  exists,
  scanProjectFiles,
  snapshotChanged,
  startDevServer,
  startStaticServer,
  stopProcessTree,
} from "./project-utils.mjs";

const DEFAULT_WIDTH = Number.parseInt(process.env.PREVIEW_VIEWPORT_WIDTH ?? "390", 10);
const DEFAULT_HEIGHT = Number.parseInt(process.env.PREVIEW_VIEWPORT_HEIGHT ?? "844", 10);

async function loadChromium() {
  try {
    const playwright = await import("playwright");
    if (playwright.chromium) return playwright.chromium;
  } catch {
    // Fall through to @playwright/test.
  }
  try {
    const playwright = await import("@playwright/test");
    if (playwright.chromium) return playwright.chromium;
  } catch {
    // Reported below.
  }
  throw new PreviewError(
    "chromium_unavailable",
    "متصفح Chromium غير متاح. ثبّت Playwright أو شغّل الخادم على جهاز يحتوي Chromium.",
  );
}

function keyInfo(key) {
  const map = {
    Enter: { keyCode: 13, code: "Enter" },
    Backspace: { keyCode: 8, code: "Backspace" },
    Tab: { keyCode: 9, code: "Tab" },
    Escape: { keyCode: 27, code: "Escape" },
    ArrowLeft: { keyCode: 37, code: "ArrowLeft" },
    ArrowUp: { keyCode: 38, code: "ArrowUp" },
    ArrowRight: { keyCode: 39, code: "ArrowRight" },
    ArrowDown: { keyCode: 40, code: "ArrowDown" },
    Delete: { keyCode: 46, code: "Delete" },
    Home: { keyCode: 36, code: "Home" },
    End: { keyCode: 35, code: "End" },
    PageUp: { keyCode: 33, code: "PageUp" },
    PageDown: { keyCode: 34, code: "PageDown" },
    " ": { keyCode: 32, code: "Space" },
  };
  return map[key] ?? null;
}

export class WebPreviewSession extends BasePreviewSession {
  async prepare() {
    const detected = await detectPreviewProject(this.projectDir);
    if (this.requestedMode === "android") {
      throw new PreviewError(
        "android_required",
        "هذه المعاينة مطلوبة كتطبيق Android؛ استخدم وضع Android.",
      );
    }
    if (detected.mode === "android") {
      throw new PreviewError(
        "android_required",
        "المشروع ينتج APK. أعد تشغيل المعاينة في وضع Android.",
        { apk: detected.apk?.path ?? null },
      );
    }

    this.mode = "web";
    this.detected = detected;
    const browserPromise = this.launchBrowser();
    const snapshotPromise = scanProjectFiles(this.projectDir);
    void browserPromise.catch(() => undefined);
    void snapshotPromise.catch(() => undefined);
    try {
      await this.prepareWebTarget(detected);
      await browserPromise;
      await this.openPage();
      this.projectSnapshot = await snapshotPromise;
    } catch (error) {
      await browserPromise.catch(() => undefined);
      await snapshotPromise.catch(() => undefined);
      await this.stopRuntime();
      throw error;
    }
  }

  async prepareWebTarget(detected) {
    if (detected.devScript) {
      this.addLog(`تشغيل خادم التطوير (${detected.devScript})...`);
      const server = await startDevServer({
        projectDir: this.projectDir,
        packageManager: detected.packageManager,
        script: detected.devScript,
        scriptBody:
          detected.packageJson?.scripts?.[detected.devScript] ?? "",
        onLog: (line) => this.addLog(line),
        // Track the process before waiting for readiness so a stop/delete can
        // terminate it even while the dev server is still starting.
        onChild: (child) => {
          this.devProcess = child;
        },
      });
      this.devProcess = server.child;
      this.url = server.url;
      return;
    }

    if (detected.staticRoot) {
      this.addLog("تشغيل خادم الملفات المبنية...");
      const server = await startStaticServer(detected.staticRoot);
      this.staticServer = server.server;
      this.url = server.url;
      return;
    }

    throw new PreviewError(
      "no_web_target",
      "لم يتم العثور على خادم تطوير أو مجلد build/dist يحتوي index.html.",
    );
  }

  async launchBrowser() {
    const chromium = await loadChromium();
    const executablePath =
      process.env.PREVIEW_CHROMIUM_PATH ||
      ((await exists("/usr/bin/chromium")) ? "/usr/bin/chromium" : undefined);
    this.addLog("تشغيل Chromium وبدء البث عبر DevTools Protocol...");
    this.browser = await chromium.launch({
      headless: true,
      executablePath,
      args: [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--hide-scrollbars",
      ],
    });
    this.context = await this.browser.newContext({
      viewport: { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      locale: "ar",
      colorScheme: process.env.PREVIEW_COLOR_SCHEME || "light",
    });
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(30_000);

    this.page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") {
        this.addLog(`[${message.type()}] ${message.text()}`);
      }
    });
    this.page.on("pageerror", (error) => {
      this.addLog(`[pageerror] ${error.message}`);
    });
    this.page.on("crash", () => {
      this.addLog("[crash] تعطّلت صفحة المعاينة.");
    });

    this.cdp = await this.context.newCDPSession(this.page);
    await this.cdp.send("Page.enable");
    this.cdp.on("Page.screencastFrame", (frame) => {
      this.lastFrame = {
        data: frame.data,
        width: frame.metadata?.deviceWidth ?? DEFAULT_WIDTH,
        height: frame.metadata?.deviceHeight ?? DEFAULT_HEIGHT,
        mime: "image/jpeg",
      };
      this.lastFrameAt = Date.now();
      this.broadcast({ type: "frame", ...this.lastFrame, at: this.lastFrameAt });
      this.cdp
        ?.send("Page.screencastFrameAck", { sessionId: frame.sessionId })
        .catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 72,
      maxWidth: DEFAULT_WIDTH * 2,
      maxHeight: DEFAULT_HEIGHT * 2,
    });
  }

  async openPage() {
    await this.page.goto(this.url, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    this.url = this.page.url();
    this.viewport = { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
    this.addLog("المعاينة جاهزة.");
  }

  async reload() {
    if (!this.page || this.page.isClosed()) {
      throw new PreviewError("not_ready", "صفحة المعاينة غير متاحة.");
    }
    await this.page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
    this.url = this.page.url();
    this.addLog("تم تحديث المعاينة.");
    this.broadcast({ type: "state", state: this.getState() });
  }

  async navigate(url) {
    if (!this.page || this.page.isClosed()) {
      throw new PreviewError("not_ready", "صفحة المعاينة غير متاحة.");
    }
    await this.page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    this.url = this.page.url();
    this.broadcast({ type: "state", state: this.getState() });
  }

  async screenshot() {
    if (!this.page || this.page.isClosed()) {
      throw new PreviewError("not_ready", "صفحة المعاينة غير متاحة.");
    }
    const buffer = await this.page.screenshot({
      type: "jpeg",
      quality: 80,
    });
    return {
      data: buffer.toString("base64"),
      mime: "image/jpeg",
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    };
  }

  async dispatchInput(event) {
    if (!this.cdp) {
      throw new PreviewError("not_ready", "قناة DevTools غير متاحة.");
    }
    const x = Number(event.x ?? 0);
    const y = Number(event.y ?? 0);
    switch (event.type) {
      case "click":
        await this.dispatchClick(x, y);
        return;
      case "doubleClick":
        await this.dispatchClick(x, y, 2);
        return;
      case "move":
        await this.cdp.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x,
          y,
        });
        return;
      case "dragStart":
        await this.cdp.send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x,
          y,
          button: "left",
          buttons: 1,
          clickCount: 1,
        });
        return;
      case "dragMove":
        await this.cdp.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x,
          y,
          button: "left",
          buttons: 1,
        });
        return;
      case "dragEnd":
        await this.cdp.send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x,
          y,
          button: "left",
          buttons: 0,
          clickCount: 1,
        });
        return;
      case "scroll":
        await this.cdp.send("Input.dispatchMouseEvent", {
          type: "mouseWheel",
          x,
          y,
          deltaX: Number(event.deltaX ?? 0),
          deltaY: Number(event.deltaY ?? 0),
        });
        return;
      case "type":
        await this.cdp.send("Input.insertText", {
          text: String(event.text ?? ""),
        });
        return;
      case "key":
        await this.dispatchKey(String(event.key ?? ""));
        return;
      default:
        throw new PreviewError(
          "invalid_input",
          `نوع إدخال غير معروف: ${event.type}`,
        );
    }
  }

  async dispatchClick(x, y, clickCount = 1) {
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      buttons: 1,
      clickCount,
    });
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      buttons: 0,
      clickCount,
    });
  }

  async dispatchKey(key) {
    const info = keyInfo(key);
    if (!info) {
      if (key.length === 1) {
        await this.cdp.send("Input.insertText", { text: key });
      }
      return;
    }
    const base = {
      key,
      code: info.code,
      windowsVirtualKeyCode: info.keyCode,
      nativeVirtualKeyCode: info.keyCode,
    };
    await this.cdp.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      ...base,
    });
    if (key.length === 1) {
      await this.cdp.send("Input.dispatchKeyEvent", {
        type: "char",
        text: key,
        ...base,
      });
    }
    await this.cdp.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      ...base,
    });
  }

  async checkForChanges() {
    if (this.status === PREVIEW_STATUS.error) {
      // A failed build may have produced the missing target. Re-probe
      // without tearing down the error message.
      try {
        await detectPreviewProject(this.projectDir);
        await this.restart();
      } catch {
        // Still nothing to preview.
      }
      return;
    }
    if (this.status !== PREVIEW_STATUS.ready) return;
    const next = await scanProjectFiles(this.projectDir);
    if (snapshotChanged(this.projectSnapshot, next)) {
      this.projectSnapshot = next;
      this.scheduleReload("تغيّرت ملفات المشروع");
    }
  }

  async stopRuntime() {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = null;
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = null;
    try {
      await this.page?.close();
    } catch {
      // Already closed.
    }
    this.page = null;
    this.cdp = null;
    try {
      await this.context?.close();
    } catch {
      // Already closed.
    }
    this.context = null;
    try {
      await this.browser?.close();
    } catch {
      // Already closed.
    }
    this.browser = null;
    stopProcessTree(this.devProcess);
    this.devProcess = null;
    if (this.staticServer) {
      await new Promise((resolveClose) => {
        this.staticServer.close(() => resolveClose());
      });
      this.staticServer = null;
    }
  }
}
