import { spawn } from "node:child_process";
import { BasePreviewSession, PREVIEW_STATUS } from "./session-base.mjs";
import {
  PreviewError,
  findNewestApk,
  resolveAndroidTools,
  runCommand,
} from "./project-utils.mjs";

const KEYCODES = {
  Enter: 66,
  Backspace: 67,
  Tab: 61,
  Escape: 111,
  ArrowLeft: 21,
  ArrowUp: 19,
  ArrowRight: 22,
  ArrowDown: 20,
  Delete: 112,
  Home: 122,
  End: 123,
  PageUp: 92,
  PageDown: 93,
  " ": 62,
};

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

export class AndroidPreviewSession extends BasePreviewSession {
  async prepare() {
    this.mode = "android";
    this.tools = await resolveAndroidTools();
    if (!this.tools?.adb) {
      throw new PreviewError(
        "android_tools_unavailable",
        "لم يتم العثور على adb. ثبّت Android SDK أو اضبط ANDROID_HOME.",
      );
    }
    this.apk = await findNewestApk(this.projectDir, { includeNested: true });
    if (!this.apk) {
      throw new PreviewError(
        "apk_missing",
        "لم يتم العثور على ملف APK في مشروع المحادثة. أنشئ APK أولاً.",
      );
    }
    this.serial = await this.ensureDevice();
    await this.installAndLaunch(this.apk.path);
    this.startFrameLoop();
  }

  async adb(args, options = {}) {
    if (!this.tools?.adb) {
      throw new PreviewError("android_tools_unavailable", "adb غير متاح.");
    }
    const serialArgs = this.serial ? ["-s", this.serial] : [];
    const result = await runCommand(this.tools.adb, [...serialArgs, ...args], {
      timeoutMs: options.timeoutMs ?? 30_000,
    });
    if (result.code !== 0) {
      throw new PreviewError(
        "adb_failed",
        `فشل أمر adb: ${args.join(" ")}`,
        { stderr: result.stderr.slice(-4_000), stdout: result.stdout.slice(-4_000) },
      );
    }
    return result.stdout;
  }

  async listDevices() {
    const result = await runCommand(this.tools.adb, ["devices"], {
      timeoutMs: 15_000,
    });
    return result.stdout
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.trim())
      .filter((line) => line.endsWith("\tdevice"))
      .map((line) => line.split("\t")[0]);
  }

  async ensureDevice() {
    const requestedSerial = process.env.PREVIEW_ANDROID_SERIAL;
    let devices = await this.listDevices();
    if (requestedSerial && devices.includes(requestedSerial)) {
      this.addLog(`استخدام جهاز Android: ${requestedSerial}`);
      return requestedSerial;
    }
    if (devices.length > 0) {
      this.addLog(`استخدام جهاز Android: ${devices[0]}`);
      return devices[0];
    }

    if (!this.tools.emulator) {
      throw new PreviewError(
        "android_emulator_unavailable",
        "لا يوجد جهاز Android متصل، وemulator غير مثبّت. ثبّت Android Emulator أو وصّل جهازاً.",
      );
    }
    const avd = await this.pickAvd();
    this.addLog(`تشغيل محاكي Android: ${avd}...`);
    this.emulatorProcess = spawn(
      this.tools.emulator,
      [
        "-avd",
        avd,
        "-no-window",
        "-no-audio",
        "-no-boot-anim",
        "-gpu",
        "swiftshader_indirect",
        "-no-snapshot",
      ],
      {
        detached: process.platform !== "win32",
        stdio: "ignore",
        env: process.env,
      },
    );
    this.emulatorProcess.unref?.();
    this.ownsEmulator = true;

    await runCommand(this.tools.adb, ["wait-for-device"], {
      timeoutMs: 180_000,
    });
    devices = await this.listDevices();
    if (devices.length === 0) {
      throw new PreviewError(
        "android_device_unavailable",
        "لم يظهر جهاز Android بعد تشغيل المحاكي.",
      );
    }
    this.serial = devices[0];
    await this.waitForBoot();
    return this.serial;
  }

  async pickAvd() {
    const requested = process.env.PREVIEW_AVD;
    if (requested) return requested;
    const result = await runCommand(this.tools.emulator, ["-list-avds"], {
      timeoutMs: 15_000,
    });
    const avds = result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (avds.length === 0) {
      throw new PreviewError(
        "android_avd_missing",
        "لا يوجد AVD في Android SDK. أنشئ محاكياً من Android Studio أولاً.",
      );
    }
    return avds[0];
  }

  async waitForBoot() {
    const startedAt = Date.now();
    while (Date.now() - startedAt < 180_000) {
      try {
        const value = await this.adb(["shell", "getprop", "sys.boot_completed"], {
          timeoutMs: 10_000,
        });
        if (value.trim() === "1") {
          this.addLog("اكتمل تشغيل محاكي Android.");
          return;
        }
      } catch {
        // Boot is still in progress.
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 2_000));
    }
    throw new PreviewError(
      "android_boot_timeout",
      "لم يكتمل تشغيل محاكي Android خلال 3 دقائق.",
    );
  }

  async installAndLaunch(apkPath) {
    this.addLog(`تثبيت APK: ${apkPath}`);
    const install = await this.adb(["install", "-r", "-t", apkPath], {
      timeoutMs: 180_000,
    });
    if (!/Success/i.test(install)) {
      throw new PreviewError(
        "apk_install_failed",
        "فشل تثبيت APK على المحاكي.",
        { output: install.slice(-4_000) },
      );
    }
    const packageName = await this.resolvePackageName(apkPath);
    if (!packageName) {
      throw new PreviewError(
        "apk_package_unknown",
        "تعذّر تحديد اسم حزمة APK.",
      );
    }
    this.packageName = packageName;
    this.addLog(`تشغيل الحزمة: ${packageName}`);
    await this.adb(
      [
        "shell",
        "monkey",
        "-p",
        packageName,
        "-c",
        "android.intent.category.LAUNCHER",
        "1",
      ],
      { timeoutMs: 30_000 },
    );
    this.apkMtimeMs = this.apk.mtimeMs;
    this.addLog("المعاينة جاهزة.");
  }

  async resolvePackageName(apkPath) {
    if (this.tools.aapt) {
      try {
        const output = await runCommand(
          this.tools.aapt,
          ["dump", "badging", apkPath],
          { timeoutMs: 30_000 },
        );
        const match = output.stdout.match(/package: name='([^']+)'/);
        if (match) return match[1];
      } catch {
        // Fall back to pm.
      }
    }
    try {
      const output = await this.adb(["shell", "pm", "list", "packages", "-3"]);
      const packages = output
        .split(/\r?\n/)
        .map((line) => line.replace(/^package:/, "").trim())
        .filter(Boolean);
      return packages.at(-1) ?? null;
    } catch {
      return null;
    }
  }

  startFrameLoop() {
    if (this.frameTimer) clearInterval(this.frameTimer);
    this.frameTimer = setInterval(() => {
      void this.captureFrame();
    }, 1_200);
    this.frameTimer.unref?.();
  }

  async captureFrame() {
    if (this.capturing || this.status !== PREVIEW_STATUS.ready) return;
    this.capturing = true;
    try {
      const buffer = await this.screencap();
      if (!buffer?.length) return;
      this.lastFrame = {
        data: buffer.toString("base64"),
        width: this.screenWidth ?? 1080,
        height: this.screenHeight ?? 1920,
        mime: "image/png",
      };
      this.lastFrameAt = Date.now();
      this.broadcast({ type: "frame", ...this.lastFrame, at: this.lastFrameAt });
    } catch (error) {
      this.addLog(`تعذّر التقاط شاشة Android: ${error.message}`);
    } finally {
      this.capturing = false;
    }
  }

  screencap() {
    return new Promise((resolveBuffer, reject) => {
      const serialArgs = this.serial ? ["-s", this.serial] : [];
      const child = spawn(
        this.tools.adb,
        [...serialArgs, "exec-out", "screencap", "-p"],
        { stdio: ["ignore", "pipe", "pipe"] },
      );
      const chunks = [];
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new PreviewError("screencap_timeout", "انتهت مهلة لقطة الشاشة."));
      }, 15_000);
      child.stdout?.on("data", (chunk) => chunks.push(chunk));
      child.stderr?.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(
            new PreviewError("screencap_failed", stderr || `adb exit ${code}`),
          );
          return;
        }
        const buffer = Buffer.concat(chunks);
        const size = readPngSize(buffer);
        if (size) {
          this.screenWidth = size.width;
          this.screenHeight = size.height;
        }
        resolveBuffer(buffer);
      });
    });
  }

  async reload() {
    if (!this.packageName) {
      throw new PreviewError("not_ready", "التطبيق لم يُشغّل بعد.");
    }
    await this.adb(["shell", "am", "force-stop", this.packageName]);
    await this.adb(
      [
        "shell",
        "monkey",
        "-p",
        this.packageName,
        "-c",
        "android.intent.category.LAUNCHER",
        "1",
      ],
      { timeoutMs: 30_000 },
    );
    await this.captureFrame();
    this.addLog("تمت إعادة تشغيل تطبيق Android.");
  }

  async screenshot() {
    const buffer = await this.screencap();
    return {
      data: buffer.toString("base64"),
      mime: "image/png",
      width: this.screenWidth ?? 1080,
      height: this.screenHeight ?? 1920,
    };
  }

  async dispatchInput(event) {
    const x = Math.round(Number(event.x ?? 0));
    const y = Math.round(Number(event.y ?? 0));
    switch (event.type) {
      case "click":
        await this.adb(["shell", "input", "tap", String(x), String(y)]);
        return;
      case "dragStart":
      case "dragMove":
        return;
      case "dragEnd":
        await this.adb([
          "shell",
          "input",
          "swipe",
          String(Math.round(Number(event.x1 ?? x))),
          String(Math.round(Number(event.y1 ?? y))),
          String(x),
          String(y),
          "250",
        ]);
        return;
      case "scroll": {
        const distance = Math.round(Number(event.deltaY ?? 0));
        if (distance === 0) return;
        const startY = distance > 0 ? y + 80 : y - 80;
        const endY = distance > 0 ? y - 120 : y + 120;
        await this.adb([
          "shell",
          "input",
          "swipe",
          String(x),
          String(startY),
          String(x),
          String(endY),
          "250",
        ]);
        return;
      }
      case "type":
        await this.typeText(String(event.text ?? ""));
        return;
      case "key":
        await this.pressKey(String(event.key ?? ""));
        return;
      default:
        throw new PreviewError(
          "invalid_input",
          `نوع إدخال غير معروف: ${event.type}`,
        );
    }
  }

  async typeText(text) {
    if (!text) return;
    if (/[^\x00-\x7F]/.test(text)) {
      // `adb shell input text` is ASCII-only. The clipboard route keeps
      // Arabic and other non-Latin input usable on Android 10+.
      await this.adb([
        "shell",
        "cmd",
        "clipboard",
        "set",
        "text",
        shellQuote(text),
      ]);
      await this.adb(["shell", "input", "keyevent", "279"]);
      return;
    }
    const escaped = text.replace(/([%()<>|&;*?~`'"\\ ])/g, "\\$1").replace(/ /g, "%s");
    await this.adb(["shell", "input", "text", escaped]);
  }

  async pressKey(key) {
    const keycode = KEYCODES[key];
    if (keycode !== undefined) {
      await this.adb(["shell", "input", "keyevent", String(keycode)]);
      return;
    }
    if (key.length === 1) {
      await this.typeText(key);
    }
  }

  async checkForChanges() {
    if (this.status === PREVIEW_STATUS.error) {
      const code = this.error?.code;
      if (code === "apk_missing") {
        // A build may create the missing APK after the first attempt failed.
        try {
          const next = await findNewestApk(this.projectDir, {
            includeNested: true,
          });
          if (!next || next.mtimeMs === this.apkMtimeMs) return;
          this.apk = next;
          await this.restart();
        } catch {
          // Still no APK.
        }
        return;
      }
      if (
        code === "android_emulator_unavailable" ||
        code === "android_device_unavailable" ||
        code === "android_boot_timeout"
      ) {
        // The user may connect a device or start an emulator after the first
        // attempt failed. Recover without requiring a manual restart.
        try {
          if ((await this.listDevices()).length > 0) await this.restart();
        } catch {
          // adb is still unavailable.
        }
      }
      return;
    }
    if (this.status !== PREVIEW_STATUS.ready) return;
    const next = await findNewestApk(this.projectDir, { includeNested: true });
    if (!next || next.mtimeMs === this.apkMtimeMs) return;
    this.apk = next;
    this.apkMtimeMs = next.mtimeMs;
    this.addLog("تم اكتشاف APK جديد؛ إعادة التثبيت...");
    try {
      await this.installAndLaunch(next.path);
      await this.captureFrame();
    } catch (error) {
      this.fail(error);
    }
  }

  async stopRuntime() {
    if (this.frameTimer) clearInterval(this.frameTimer);
    this.frameTimer = null;
    try {
      if (this.packageName) {
        await this.adb(["shell", "am", "force-stop", this.packageName], {
          timeoutMs: 10_000,
        });
      }
    } catch {
      // Device may already be gone.
    }
    if (this.ownsEmulator && this.serial) {
      try {
        await this.adb(["emu", "kill"], { timeoutMs: 10_000 });
      } catch {
        // Emulator may already be gone.
      }
    }
    this.emulatorProcess = null;
    this.packageName = null;
  }
}

function readPngSize(buffer) {
  if (buffer.length < 24) return null;
  if (buffer.readUInt32BE(0) !== 0x89504e47) return null;
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}
