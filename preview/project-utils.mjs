import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { access, readFile, readdir, stat } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";

export const PREVIEW_BASE_PATH = "/preview";

const SKIP_DIRECTORIES = new Set([
  ".git",
  ".next",
  ".nuxt",
  ".output",
  ".turbo",
  ".cache",
  "coverage",
  "node_modules",
]);

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export class PreviewError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = "PreviewError";
    this.code = code;
    this.details = details;
  }
}

export async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export async function readPackageJson(projectDir) {
  const path = join(projectDir, "package.json");
  if (!(await exists(path))) return null;
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new PreviewError(
      "invalid_package_json",
      `package.json غير صالح: ${error.message}`,
    );
  }
}

async function detectPackageManager(projectDir) {
  if (await exists(join(projectDir, "pnpm-lock.yaml"))) return "pnpm";
  if (await exists(join(projectDir, "yarn.lock"))) return "yarn";
  if (await exists(join(projectDir, "bun.lockb"))) return "bun";
  return "npm";
}

export async function findStaticRoot(projectDir) {
  for (const candidate of ["dist", "build", "public", "out", "www"]) {
    const dir = join(projectDir, candidate);
    if (await exists(join(dir, "index.html"))) return dir;
  }
  if (await exists(join(projectDir, "index.html"))) return projectDir;
  return null;
}

const APK_SEARCH_ROOTS = [
  "app/build/outputs/apk",
  "android/app/build/outputs/apk",
  "build/outputs/apk",
];

/**
 * @param {string} projectDir
 * @returns {Promise<{ path: string, mtimeMs: number } | null>}
 */
export async function findNewestApk(projectDir, { includeNested = false } = {}) {
  /** @type {{ path: string, mtimeMs: number } | null} */
  let newest = null;
  const consider = async (path) => {
    try {
      const info = await stat(path);
      if (!newest || info.mtimeMs > newest.mtimeMs) {
        newest = { path, mtimeMs: info.mtimeMs };
      }
    } catch {
      // Ignore files removed while scanning.
    }
  };
  const visit = async (dir, depth) => {
    if (depth > 6) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) continue;
        await visit(path, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith(".apk")) {
        await consider(path);
      }
    }
  };
  const scanTarget = async (base, { includeDirectFiles = true } = {}) => {
    for (const candidate of APK_SEARCH_ROOTS) {
      await visit(join(base, candidate), 0);
    }
    if (!includeDirectFiles) return;
    try {
      for (const entry of await readdir(base, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith(".apk")) {
          await consider(join(base, entry.name));
        }
      }
    } catch {
      // The directory may have disappeared.
    }
  };
  await scanTarget(projectDir);
  // A conversation workspace can be the parent of the actual repository. Look
  // one level down so a nested Android project is still previewable.
  if (includeNested) {
    try {
      for (const entry of await readdir(projectDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || SKIP_DIRECTORIES.has(entry.name)) continue;
        await scanTarget(join(projectDir, entry.name), {
          includeDirectFiles: false,
        });
      }
    } catch {
      // Project directory may have disappeared.
    }
  }
  return newest;
}

const FULL_STACK_DEV_SCRIPT =
  /(?:^|\s)(?:node\s+)?(?:\.\/)?scripts\/dev(?:[-.][\w-]+)?\.mjs\b/;

export async function detectPreviewProject(projectDir) {
  const pkg = await readPackageJson(projectDir);
  const staticRoot = await findStaticRoot(projectDir);
  const apk = await findNewestApk(projectDir, { includeNested: true });
  const scripts = pkg?.scripts ?? {};
  const candidateDevScript = scripts.dev ? "dev" : scripts.start ? "start" : null;
  const candidateBody = candidateDevScript
    ? String(scripts[candidateDevScript] ?? "")
    : "";
  // The Canvas repository's `dev` script starts the whole local stack, not
  // just the frontend. Never launch it from inside a preview; prefer the built
  // frontend (or its dedicated frontend script) instead.
  const isFullStackLauncher = FULL_STACK_DEV_SCRIPT.test(candidateBody);
  const devScript = isFullStackLauncher
    ? staticRoot
      ? null
      : scripts["dev:frontend"]
        ? "dev:frontend"
        : null
    : candidateDevScript;
  const hasWebTarget = Boolean(devScript || staticRoot);
  const hasAndroidTarget = Boolean(apk);
  const mode = hasAndroidTarget && !hasWebTarget ? "android" : "web";

  if (!hasWebTarget && !hasAndroidTarget) {
    throw new PreviewError(
      "no_preview_target",
      "لم يتم العثور على تطبيق ويب أو ملف APK في مشروع المحادثة. شغّل البناء أولاً.",
      { projectDir },
    );
  }

  return {
    mode,
    packageManager: await detectPackageManager(projectDir),
    packageJson: pkg,
    devScript,
    staticRoot,
    apk,
    hasWebTarget,
    hasAndroidTarget,
  };
}

export async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createNetServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });
}

export async function waitForHttp(url, { timeoutMs = 60_000, child } = {}) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    if (child && child.exitCode !== null) {
      throw new PreviewError(
        "dev_server_exited",
        `توقف خادم التطوير قبل أن يصبح جاهزاً (رمز ${child.exitCode}).`,
      );
    }
    try {
      const response = await fetch(url, { redirect: "manual" });
      // Any HTTP response means the server is listening. A 404 still proves it
      // is up; the page itself may be served under a different path.
      if (response.status > 0) return response;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 400));
  }
  throw new PreviewError(
    "dev_server_timeout",
    `لم يستجب خادم التطوير خلال ${Math.round(timeoutMs / 1000)} ثانية.`,
    { url, lastError: lastError?.message ?? null },
  );
}

export async function startStaticServer(rootDir) {
  const root = resolve(rootDir);
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(
        new URL(req.url ?? "/", "http://localhost").pathname,
      );
      const requested = pathname === "/" ? "/index.html" : pathname;
      const filePath = normalize(join(root, requested));
      if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      let target = filePath;
      if (!(await exists(target))) {
        target = join(root, "index.html");
      }
      if (!(await exists(target))) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type":
          MIME_TYPES[extname(target)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      createReadStream(target).pipe(res);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    }
  });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { server, url: `http://127.0.0.1:${port}/`, port };
}

function packageManagerCommand(packageManager) {
  if (packageManager === "pnpm") return "pnpm";
  if (packageManager === "yarn") return "yarn";
  if (packageManager === "bun") return "bun";
  return "npm";
}

function devArgsForScript({ packageManager, script, scriptBody, port }) {
  const command = packageManagerCommand(packageManager);
  const base = ["run", script];
  const lower = scriptBody.toLowerCase();

  if (lower.includes("next")) {
    return {
      command,
      args: [
        ...base,
        "--",
        "--port",
        String(port),
        "--hostname",
        "127.0.0.1",
      ],
    };
  }
  if (lower.includes("vite")) {
    return {
      command,
      args: [...base, "--", "--host", "127.0.0.1", "--port", String(port)],
    };
  }
  // Custom dev servers usually honor PORT. Passing unknown flags is worse
  // than letting them choose their own URL; the stdout parser below still
  // finds the actual address.
  return { command, args: base };
}

export async function startDevServer({
  projectDir,
  packageManager,
  script,
  scriptBody,
  onLog,
  onChild,
}) {
  const port = await getFreePort();
  const { command, args } = devArgsForScript({
    packageManager,
    script,
    scriptBody,
    port,
  });
  const logs = [];
  const appendLog = (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 200) logs.shift();
    onLog?.(text);
  };
  const child = spawn(command, args, {
    cwd: projectDir,
    detached: process.platform !== "win32",
    env: {
      ...process.env,
      BROWSER: "none",
      HOST: "127.0.0.1",
      PORT: String(port),
      FORCE_COLOR: "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", appendLog);
  child.stderr?.on("data", appendLog);
  onChild?.(child);

  const expectedUrl = `http://127.0.0.1:${port}/`;
  let url = expectedUrl;
  try {
    await waitForHttp(expectedUrl, { child, timeoutMs: 90_000 });
  } catch (error) {
    // Some servers print their real URL (Vite picks another port when the
    // requested one is taken). Try every URL found in the captured output.
    const match = logs
      .join("")
      .match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+\/?/);
    if (!match) {
      stopProcessTree(child);
      throw new PreviewError(error.code ?? "dev_server_failed", error.message, {
        logs: logs.join("").slice(-8_000),
      });
    }
    url = match[0];
    await waitForHttp(url, { child, timeoutMs: 30_000 });
  }

  return { child, url, port, logs };
}

export function stopProcessTree(child, signal = "SIGTERM") {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === "win32") {
      child.kill(signal);
    } else if (child.pid) {
      process.kill(-child.pid, signal);
    }
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Already gone.
    }
  }
}

export async function scanProjectFiles(projectDir, { maxFiles = 4_000 } = {}) {
  const snapshot = new Map();
  let count = 0;
  const visit = async (dir, depth) => {
    if (depth > 6 || count >= maxFiles) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (count >= maxFiles) return;
      if (entry.isSymbolicLink()) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) continue;
        await visit(path, depth + 1);
      } else if (entry.isFile()) {
        try {
          const info = await stat(path);
          snapshot.set(path, info.mtimeMs);
          count += 1;
        } catch {
          // Ignore files removed while scanning.
        }
      }
    }
  };
  await visit(projectDir, 0);
  return snapshot;
}

export function snapshotChanged(previous, next) {
  if (!previous || previous.size !== next.size) return true;
  for (const [path, mtime] of next) {
    if (previous.get(path) !== mtime) return true;
  }
  return false;
}

export async function resolveAndroidTools() {
  const roots = [
    process.env.PREVIEW_ANDROID_HOME,
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    "/workspace/.android-sdk",
    join(process.env.HOME ?? "", "Android", "Sdk"),
  ].filter(Boolean);

  for (const root of roots) {
    const adb = join(
      root,
      "platform-tools",
      process.platform === "win32" ? "adb.exe" : "adb",
    );
    if (!(await exists(adb))) continue;
    const emulator = join(
      root,
      "emulator",
      process.platform === "win32" ? "emulator.exe" : "emulator",
    );
    let aapt = null;
    const buildTools = join(root, "build-tools");
    try {
      const versions = (await readdir(buildTools)).sort().reverse();
      for (const version of versions) {
        const candidate = join(
          buildTools,
          version,
          process.platform === "win32" ? "aapt.exe" : "aapt",
        );
        if (await exists(candidate)) {
          aapt = candidate;
          break;
        }
      }
    } catch {
      // build-tools is optional; package discovery falls back to pm.
    }
    return {
      root,
      adb,
      emulator: (await exists(emulator)) ? emulator : null,
      aapt,
    };
  }
  return null;
}

export function runCommand(command, args, { timeoutMs = 30_000, cwd } = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(
        new PreviewError(
          "command_timeout",
          `انتهت مهلة الأمر: ${command} ${args.join(" ")}`,
        ),
      );
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveRun({ code: code ?? -1, stdout, stderr });
    });
  });
}
