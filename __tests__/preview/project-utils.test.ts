// @vitest-environment node
import { mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PreviewError,
  detectPreviewProject,
  findNewestApk,
  scanProjectFiles,
  snapshotChanged,
  startStaticServer,
} from "../../preview/project-utils.mjs";

const roots: string[] = [];

async function makeRoot() {
  const root = await mkdtemp(join(tmpdir(), "preview-utils-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("detectPreviewProject", () => {
  it("detects a web app from its dev script", async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ scripts: { dev: "vite" } }),
    );

    const project = await detectPreviewProject(root);

    expect(project.mode).toBe("web");
    expect(project.devScript).toBe("dev");
  });

  it("does not launch a full-stack dev launcher when a build exists", async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        scripts: { dev: "node scripts/dev-with-automation.mjs" },
      }),
    );
    await mkdir(join(root, "build"));
    await writeFile(join(root, "build", "index.html"), "<h1>Built</h1>");

    const project = await detectPreviewProject(root);

    expect(project.devScript).toBeNull();
    expect(project.staticRoot).toBe(join(root, "build"));
  });

  it("prefers a dedicated frontend script when a launcher has no build", async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        scripts: {
          dev: "node scripts/dev-with-automation.mjs",
          "dev:frontend": "react-router dev",
        },
      }),
    );

    const project = await detectPreviewProject(root);

    expect(project.devScript).toBe("dev:frontend");
  });

  it("detects a built web app from its static root", async () => {
    const root = await makeRoot();
    await mkdir(join(root, "dist"));
    await writeFile(join(root, "dist", "index.html"), "<h1>Built</h1>");

    const project = await detectPreviewProject(root);

    expect(project.mode).toBe("web");
    expect(project.staticRoot).toBe(join(root, "dist"));
  });

  it("detects an Android APK in the standard build output", async () => {
    const root = await makeRoot();
    const apkDir = join(
      root,
      "android",
      "app",
      "build",
      "outputs",
      "apk",
      "debug",
    );
    await mkdir(apkDir, { recursive: true });
    await writeFile(join(apkDir, "app-debug.apk"), "apk");

    const project = await detectPreviewProject(root);

    expect(project.mode).toBe("android");
    expect(project.apk?.path).toBe(join(apkDir, "app-debug.apk"));
  });

  it("detects an APK in a repository nested under the workspace", async () => {
    const root = await makeRoot();
    const apkDir = join(
      root,
      "repo",
      "android",
      "app",
      "build",
      "outputs",
      "apk",
      "debug",
    );
    await mkdir(apkDir, { recursive: true });
    await writeFile(join(apkDir, "app-debug.apk"), "apk");

    const project = await detectPreviewProject(root);

    expect(project.mode).toBe("android");
    expect(project.apk?.path).toBe(join(apkDir, "app-debug.apk"));
  });

  it("ignores APKs nested in unrelated folders", async () => {
    const root = await makeRoot();
    await mkdir(join(root, "unrelated"), { recursive: true });
    await writeFile(join(root, "unrelated", "app.apk"), "apk");

    await expect(detectPreviewProject(root)).rejects.toMatchObject({
      code: "no_preview_target",
    });
  });

  it("reports a project with no web or Android target", async () => {
    const root = await makeRoot();

    await expect(detectPreviewProject(root)).rejects.toBeInstanceOf(
      PreviewError,
    );
  });
});

describe("findNewestApk", () => {
  it("returns the newest APK", async () => {
    const root = await makeRoot();
    const apkDir = join(root, "android", "app", "build", "outputs", "apk");
    await mkdir(apkDir, { recursive: true });
    const older = join(apkDir, "older.apk");
    const newer = join(apkDir, "newer.apk");
    await writeFile(older, "old");
    await writeFile(newer, "new");
    await utimes(older, new Date("2024-01-01"), new Date("2024-01-01"));
    await utimes(newer, new Date("2024-06-01"), new Date("2024-06-01"));

    await expect(findNewestApk(root)).resolves.toMatchObject({ path: newer });
  });
});

describe("scanProjectFiles", () => {
  it("skips node_modules and reports file changes", async () => {
    const root = await makeRoot();
    await mkdir(join(root, "node_modules", "pkg"), { recursive: true });
    await writeFile(join(root, "node_modules", "pkg", "index.js"), "ignored");
    await writeFile(join(root, "index.js"), "one");

    const before = await scanProjectFiles(root);
    expect([...before.keys()]).toEqual([join(root, "index.js")]);

    await writeFile(join(root, "index.js"), "two");
    await writeFile(join(root, "extra.js"), "new");
    const after = await scanProjectFiles(root);

    expect(snapshotChanged(before, after)).toBe(true);
    expect(snapshotChanged(after, after)).toBe(false);
  });
});

describe("startStaticServer", () => {
  it("serves the built index with no-store caching", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "index.html"), "<h1>Preview</h1>");
    const { server, url } = await startStaticServer(root);

    try {
      const response = await fetch(url);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.text()).resolves.toContain("Preview");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
