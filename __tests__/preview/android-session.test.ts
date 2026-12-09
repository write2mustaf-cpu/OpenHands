// @vitest-environment node
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AndroidPreviewSession } from "../../preview/android-session.mjs";
import { PREVIEW_STATUS } from "../../preview/session-base.mjs";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const FAKE_ADB = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (process.env.FAKE_ADB_LOG) {
  fs.appendFileSync(process.env.FAKE_ADB_LOG, JSON.stringify(args) + "\\n");
}
const has = (value) => args.includes(value);
if (has("devices")) {
  process.stdout.write("List of devices attached\\nfake-device\\tdevice\\n");
} else if (has("getprop")) {
  process.stdout.write("1\\n");
} else if (has("install")) {
  process.stdout.write("Success\\n");
} else if (has("monkey")) {
  process.stdout.write("Events injected: 1\\n");
} else if (has("exec-out")) {
  process.stdout.write(Buffer.from("${PNG_1X1}", "base64"));
} else if (has("pm") && has("list")) {
  process.stdout.write("package:com.example.preview\\n");
} else if (has("force-stop") || has("input") || has("emu")) {
  process.stdout.write("");
} else {
  process.stdout.write("\\n");
}
`;

const roots: string[] = [];
let previousAndroidHome: string | undefined;
let previousLog: string | undefined;

async function makeProject({ withApk = true } = {}) {
  const root = await mkdtemp(join(tmpdir(), "preview-android-"));
  roots.push(root);
  const sdk = join(root, "sdk");
  const platformTools = join(sdk, "platform-tools");
  await mkdir(platformTools, { recursive: true });
  const adb = join(platformTools, "adb");
  await writeFile(adb, FAKE_ADB);
  await chmod(adb, 0o755);

  const project = join(root, "project");
  const apkDir = join(
    project,
    "android",
    "app",
    "build",
    "outputs",
    "apk",
    "debug",
  );
  await mkdir(apkDir, { recursive: true });
  if (withApk) await writeFile(join(apkDir, "app-debug.apk"), "apk");

  const log = join(root, "adb.log");
  process.env.PREVIEW_ANDROID_HOME = sdk;
  process.env.FAKE_ADB_LOG = log;
  return { project, apkDir, log };
}

async function waitForStatus(
  session: AndroidPreviewSession,
  status: string,
  timeoutMs = 8_000,
) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (session.status === status) return;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error(`Timed out waiting for ${status}; got ${session.status}`);
}

beforeEach(() => {
  previousAndroidHome = process.env.PREVIEW_ANDROID_HOME;
  previousLog = process.env.FAKE_ADB_LOG;
});

afterEach(async () => {
  if (previousAndroidHome === undefined) {
    delete process.env.PREVIEW_ANDROID_HOME;
  } else {
    process.env.PREVIEW_ANDROID_HOME = previousAndroidHome;
  }
  if (previousLog === undefined) {
    delete process.env.FAKE_ADB_LOG;
  } else {
    process.env.FAKE_ADB_LOG = previousLog;
  }
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("AndroidPreviewSession", () => {
  it("installs the APK on a connected device and streams a frame", async () => {
    const { project, log } = await makeProject();
    const session = new AndroidPreviewSession({
      id: "android-1",
      projectDir: project,
      requestedMode: "android",
      logger: console,
    });

    await session.start();

    expect(session.status).toBe(PREVIEW_STATUS.ready);
    expect(session.packageName).toBe("com.example.preview");
    await session.captureFrame();
    expect(session.lastFrame).toMatchObject({ width: 1, height: 1 });

    const adbCalls = (await readFile(log, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as string[]);
    expect(adbCalls.some((args) => args.includes("install"))).toBe(true);
    expect(adbCalls.some((args) => args.includes("monkey"))).toBe(true);

    await session.stop();
    expect(session.status).toBe(PREVIEW_STATUS.stopped);
  });

  it("recovers when a build creates the missing APK", async () => {
    const { project, apkDir } = await makeProject({ withApk: false });
    const session = new AndroidPreviewSession({
      id: "android-2",
      projectDir: project,
      requestedMode: "android",
      logger: console,
    });

    await session.start();
    expect(session.status).toBe(PREVIEW_STATUS.error);
    expect(session.error?.code).toBe("apk_missing");

    await writeFile(join(apkDir, "app-debug.apk"), "apk");
    await waitForStatus(session, PREVIEW_STATUS.ready);

    expect(session.packageName).toBe("com.example.preview");
    await session.stop();
  });
});
