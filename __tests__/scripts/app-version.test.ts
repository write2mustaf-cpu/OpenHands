// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import {
  androidVersionCode,
  bumpVersion,
  compareVersions,
  incrementVersion,
  readVersionState,
  validateVersionState,
} from "../../scripts/lib/app-version.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const temporaryRoots: string[] = [];

async function createVersionFixture() {
  const root = await mkdtemp(join(tmpdir(), "agent-canvas-version-"));
  temporaryRoots.push(root);
  await mkdir(join(root, "config"), { recursive: true });
  await mkdir(join(root, "android/app"), { recursive: true });
  await writeFile(
    join(root, "package.json"),
    JSON.stringify(
      { name: "@openhands/agent-canvas", version: "1.47.2" },
      null,
      2,
    ),
  );
  await writeFile(
    join(root, "package-lock.json"),
    JSON.stringify(
      {
        name: "@openhands/agent-canvas",
        version: "1.47.2",
        lockfileVersion: 3,
        packages: {
          "": { name: "@openhands/agent-canvas", version: "1.47.2" },
        },
      },
      null,
      2,
    ),
  );
  await writeFile(
    join(root, "config/defaults.json"),
    JSON.stringify({ versions: { agentCanvas: "1.47.2" } }, null, 2),
  );
  await writeFile(
    join(root, "android/app/build.gradle"),
    'android {\n  defaultConfig {\n    versionCode 14702\n    versionName "1.47.2"\n  }\n}\n',
  );
  await writeFile(
    join(root, "README.md"),
    "docker pull ghcr.io/openhands/agent-canvas:1.47.2\n",
  );
  await writeFile(
    join(root, "README.windows.md"),
    "docker pull ghcr.io/openhands/agent-canvas:1.47.2\n",
  );
  await writeFile(
    join(root, ".release-please-manifest.json"),
    JSON.stringify({ ".": "1.47.2" }, null, 2),
  );
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("app version calculation", () => {
  it("increments each semver component and compares versions", () => {
    expect(incrementVersion("1.47.2", "patch")).toBe("1.47.3");
    expect(incrementVersion("1.47.2", "minor")).toBe("1.48.0");
    expect(incrementVersion("1.47.2", "major")).toBe("2.0.0");
    expect(compareVersions("1.48.0", "1.47.9")).toBe(1);
    expect(compareVersions("1.47.2", "1.47.2")).toBe(0);
  });

  it("derives an increasing Android versionCode", () => {
    expect(androidVersionCode("1.47.2")).toBe(14702);
    expect(androidVersionCode("1.48.0")).toBe(14800);
    expect(androidVersionCode("1.48.0")).toBeGreaterThan(14702);
  });

  it("rejects pre-release versions that would reuse a versionCode", () => {
    expect(() => androidVersionCode("1.48.0-beta.1")).toThrow(/stable semver/);
  });
});

describe("repository version sources", () => {
  it("keeps package, lockfile, defaults, manifest, docs, and Android in sync", async () => {
    const state = await readVersionState(repoRoot);

    expect(validateVersionState(state)).toEqual([]);
  });
});

describe("version file updates", () => {
  it("updates every version source and verifies the result", async () => {
    const root = await createVersionFixture();

    const result = await bumpVersion(root, { version: "1.48.0" });

    expect(result.previous.packageVersion).toBe("1.47.2");
    expect(result.next.packageVersion).toBe("1.48.0");
    expect(result.next.androidVersionCode).toBe(14800);

    const state = await readVersionState(root);
    expect(validateVersionState(state)).toEqual([]);
    expect(state.packageLockVersion).toBe("1.48.0");
    expect(state.packageLockRootVersion).toBe("1.48.0");
    expect(state.defaultsVersion).toBe("1.48.0");
    expect(state.releasePleaseVersion).toBe("1.48.0");
    expect(state.androidVersionName).toBe("1.48.0");
    expect(state.androidVersionCode).toBe(14800);

    const gradle = await readFile(
      join(root, "android/app/build.gradle"),
      "utf8",
    );
    expect(gradle).toContain("versionCode 14800");
    expect(gradle).toContain('versionName "1.48.0"');
  });

  it("refuses a version that is not greater than the current one", async () => {
    const root = await createVersionFixture();

    await expect(bumpVersion(root, { version: "1.47.2" })).rejects.toThrow(
      /must be greater/,
    );
    await expect(bumpVersion(root, { version: "1.47.1" })).rejects.toThrow(
      /must be greater/,
    );
  });
});
