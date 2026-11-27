import { describe, expect, it } from "vitest";
import {
  RepositoryFusionEngine,
  type FusionFileClient,
} from "./repository-fusion-service";
import type { FusionRunCommand } from "./repository-fusion-types";

const analysisPayload = {
  base: {
    name: "base",
    branch: "main",
    commit: "abc1234",
    fileCount: 2,
    totalBytes: 100,
    languages: { TypeScript: 2 },
    packageName: "base",
    dependencies: { react: "18.2.0" },
  },
  source: {
    name: "source",
    branch: "main",
    commit: "def5678",
    fileCount: 2,
    totalBytes: 100,
    languages: { TypeScript: 2 },
    packageName: "source",
    dependencies: { react: "18.3.0", zod: "3.23.0" },
  },
  features: [
    {
      id: "src-feature",
      name: "feature",
      path: "src/feature",
      files: ["src/feature/index.ts"],
      extraFiles: [],
      fileCount: 1,
      sizeBytes: 50,
      languages: ["TypeScript"],
      symbols: [{ name: "run", kind: "symbol", file: "src/feature/index.ts" }],
      internalImports: [],
      externalDependencies: { zod: "3.23.0" },
      conflictFiles: [],
      symbolConflicts: [],
      sharedWithBase: false,
    },
  ],
  sharedFeatures: [],
  conflicts: { files: [], symbols: [], dependencies: [] },
};

function createRunner(): { run: FusionRunCommand; commands: string[] } {
  const commands: string[] = [];
  const run: FusionRunCommand = async (command) => {
    commands.push(command);
    if (command.includes("git clone")) {
      return { exit_code: 0, stdout: "", stderr: "" };
    }
    if (command.includes("analyze_repository_fusion.py")) {
      return {
        exit_code: 0,
        stdout: JSON.stringify(analysisPayload),
        stderr: "",
      };
    }
    if (command.includes("status --porcelain")) {
      return {
        exit_code: 0,
        stdout: " M src/feature/index.ts\n",
        stderr: "",
      };
    }
    if (command.includes("status --short")) {
      return {
        exit_code: 0,
        stdout: "## main\n M src/feature/index.ts\n",
        stderr: "",
      };
    }
    if (command.includes("diff --stat")) {
      return { exit_code: 0, stdout: " 1 file changed\n", stderr: "" };
    }
    return { exit_code: 0, stdout: "", stderr: "" };
  };
  return { run, commands };
}

function createFileClient(
  initial: Record<string, string> = {},
  failUpload?: (path: string) => boolean,
): FusionFileClient & { files: Map<string, string> } {
  const files = new Map(Object.entries(initial));
  return {
    files,
    downloadFile: async (path) => {
      const value = files.get(path);
      if (value === undefined) throw new Error(`Not found: ${path}`);
      return new TextEncoder().encode(value).buffer as ArrayBuffer;
    },
    uploadFile: async (content, destinationPath, _fileName) => {
      if (failUpload?.(destinationPath)) {
        throw new Error(`Upload failed: ${destinationPath}`);
      }
      const text = typeof content === "string" ? content : await content.text();
      files.set(destinationPath, text);
      return { ok: true };
    },
  };
}

describe("RepositoryFusionEngine", () => {
  it("clones both repositories and returns a parsed analysis", async () => {
    const { run, commands } = createRunner();
    const fileClient = createFileClient();
    const engine = new RepositoryFusionEngine(
      run,
      fileClient,
      "workspace/project",
    );

    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });

    expect(analysis.features).toHaveLength(1);
    expect(
      commands.filter((command) => command.includes("git clone")),
    ).toHaveLength(2);
    expect(commands.some((command) => command.includes("--depth 1"))).toBe(
      true,
    );
    expect(commands.some((command) => command.includes("os.makedirs"))).toBe(
      true,
    );
  });

  it("rejects invalid URLs before running any command", async () => {
    const { run, commands } = createRunner();
    const engine = new RepositoryFusionEngine(
      run,
      createFileClient(),
      "workspace/project",
    );

    await expect(
      engine.analyze({
        baseUrl: "--upload-pack=evil",
        sourceUrl: "https://github.com/example/source.git",
      }),
    ).rejects.toThrow("Base repository");
    expect(commands).toHaveLength(0);
  });

  it("copies selected files, merges only requested dependencies, and reports status", async () => {
    const { run } = createRunner();
    const fileClient = createFileClient();
    const engine = new RepositoryFusionEngine(
      run,
      fileClient,
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });
    fileClient.files.set(
      `${analysis.sourceDir}/src/feature/index.ts`,
      "export function run() { return 1; }\n",
    );
    fileClient.files.set(
      `${analysis.sourceDir}/package.json`,
      JSON.stringify({
        name: "source",
        dependencies: { react: "18.3.0", zod: "3.23.0" },
      }),
    );
    fileClient.files.set(
      `${analysis.baseDir}/package.json`,
      JSON.stringify({
        name: "base",
        dependencies: { react: "18.2.0" },
      }),
    );

    const result = await engine.apply({
      analysis,
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
      features: analysis.features,
      options: {
        overwriteExisting: false,
        mergeDependencies: true,
        overwriteDependencyVersions: false,
        verifyBuild: false,
      },
    });

    expect(result.applied).toEqual(["src/feature/index.ts"]);
    expect(result.dependenciesAdded).toEqual({ zod: "3.23.0" });
    expect(result.status).toContain("src/feature/index.ts");
    expect(
      fileClient.files.get(`${analysis.baseDir}/src/feature/index.ts`),
    ).toContain("export function run");
    expect(
      JSON.parse(
        fileClient.files.get(`${analysis.baseDir}/package.json`) ?? "{}",
      ).dependencies.zod,
    ).toBe("3.23.0");
  });

  it("quotes valid branch values and rejects shell-like names", async () => {
    const { run, commands } = createRunner();
    const engine = new RepositoryFusionEngine(
      run,
      createFileClient(),
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });

    await engine.gitAction(analysis, "create-branch", "feature/one");
    const command = commands.find((item) => item.includes("checkout -b"));
    expect(command).toContain('"feature/one"');

    await expect(
      engine.gitAction(
        analysis,
        "create-branch",
        "feature/one; touch /tmp/pwned",
      ),
    ).rejects.toThrow("Branch names");
  });

  it("blocks pull while the base checkout has local changes", async () => {
    const { run, commands } = createRunner();
    const engine = new RepositoryFusionEngine(
      run,
      createFileClient(),
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });

    await expect(engine.gitAction(analysis, "pull")).rejects.toThrow(
      "local changes",
    );
    expect(commands.some((command) => command.includes("git -C"))).toBe(true);
    expect(commands.some((command) => command.includes("pull --ff-only"))).toBe(
      false,
    );
  });

  it("uses the base package manager when verifying the build", async () => {
    const { run, commands } = createRunner();
    const fileClient = createFileClient();
    const engine = new RepositoryFusionEngine(
      run,
      fileClient,
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });
    fileClient.files.set(
      `${analysis.sourceDir}/src/feature/index.ts`,
      "export function run() { return 1; }\n",
    );
    fileClient.files.set(
      `${analysis.sourceDir}/package.json`,
      JSON.stringify({
        name: "source",
        dependencies: { zod: "3.23.0" },
      }),
    );
    fileClient.files.set(
      `${analysis.baseDir}/package.json`,
      JSON.stringify({
        name: "base",
        dependencies: {},
        scripts: { build: "vite build" },
      }),
    );
    fileClient.files.set(
      `${analysis.baseDir}/pnpm-lock.yaml`,
      "lockfileVersion: 9\n",
    );

    await engine.apply({
      analysis,
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
      features: analysis.features,
      options: {
        overwriteExisting: false,
        mergeDependencies: true,
        overwriteDependencyVersions: false,
        verifyBuild: true,
      },
    });

    expect(commands.some((command) => command.startsWith("pnpm install"))).toBe(
      true,
    );
    expect(
      commands.some((command) => command.startsWith("pnpm run build")),
    ).toBe(true);
  });

  it("overwrites only explicitly selected conflicting files", async () => {
    const { run } = createRunner();
    const fileClient = createFileClient();
    const engine = new RepositoryFusionEngine(
      run,
      fileClient,
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });
    fileClient.files.set(
      `${analysis.baseDir}/src/feature/index.ts`,
      "export function run() { return 0; }\n",
    );
    fileClient.files.set(
      `${analysis.sourceDir}/src/feature/index.ts`,
      "export function run() { return 1; }\n",
    );

    const result = await engine.apply({
      analysis,
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
      features: analysis.features,
      options: {
        overwriteExisting: false,
        overwriteFiles: ["src/feature/index.ts"],
        mergeDependencies: false,
        overwriteDependencyVersions: false,
        verifyBuild: false,
      },
    });

    expect(result.applied).toEqual(["src/feature/index.ts"]);
    expect(result.backups).toHaveLength(1);
    expect(
      fileClient.files.get(`${analysis.baseDir}/src/feature/index.ts`),
    ).toContain("return 1");
  });

  it("restores an overwritten file from its recorded backup", async () => {
    const { run } = createRunner();
    const fileClient = createFileClient();
    const engine = new RepositoryFusionEngine(
      run,
      fileClient,
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });
    fileClient.files.set(
      `${analysis.baseDir}/src/feature/index.ts`,
      "export function run() { return 0; }\n",
    );
    fileClient.files.set(
      `${analysis.sourceDir}/src/feature/index.ts`,
      "export function run() { return 1; }\n",
    );

    const result = await engine.apply({
      analysis,
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
      features: analysis.features,
      options: {
        overwriteExisting: false,
        overwriteFiles: ["src/feature/index.ts"],
        mergeDependencies: false,
        overwriteDependencyVersions: false,
        verifyBuild: false,
      },
    });

    expect(result.backupFiles).toEqual({
      "src/feature/index.ts": `.openhands/fusion/${analysis.session}/backup/src/feature/index.ts`,
    });
    await engine.restoreBackups(analysis, result.backupFiles);
    expect(
      fileClient.files.get(`${analysis.baseDir}/src/feature/index.ts`),
    ).toContain("return 0");
  });

  it("rejects a backup path outside the fusion session", async () => {
    const { run } = createRunner();
    const engine = new RepositoryFusionEngine(
      run,
      createFileClient(),
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });

    await expect(
      engine.restoreBackups(analysis, {
        "src/feature/index.ts": "/tmp/secret",
      }),
    ).rejects.toThrow("Invalid backup path");
  });

  it("collects branches, upstream state, and the working diff", async () => {
    const { run, commands } = createRunner();
    const engine = new RepositoryFusionEngine(
      run,
      createFileClient(),
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });

    const state = await engine.gitState(analysis);

    expect(state.branches).toBeDefined();
    expect(state.diff).toBeDefined();
    expect(commands.some((command) => command.includes("branch --all"))).toBe(
      true,
    );
    expect(
      commands.some((command) => command.includes("diff --no-color")),
    ).toBe(true);
    expect(
      commands.some((command) => command.includes("--diff-filter=U")),
    ).toBe(true);
    expect(state.conflictFiles).toEqual([]);
  });

  it("restores the base checkout on demand", async () => {
    const { run, commands } = createRunner();
    const engine = new RepositoryFusionEngine(
      run,
      createFileClient(),
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });

    await engine.discardChanges(analysis);

    expect(
      commands.some((command) => command.includes("reset --hard HEAD")),
    ).toBe(true);
    expect(commands.some((command) => command.includes("clean -fd"))).toBe(
      true,
    );
  });

  it("restores the base checkout when copying a selected file fails", async () => {
    const { run, commands } = createRunner();
    const fileClient = createFileClient({}, (path) =>
      path.includes("/base/src/feature/index.ts"),
    );
    const engine = new RepositoryFusionEngine(
      run,
      fileClient,
      "workspace/project",
    );
    const analysis = await engine.analyze({
      baseUrl: "https://github.com/example/base.git",
      sourceUrl: "https://github.com/example/source.git",
    });
    fileClient.files.set(
      `${analysis.sourceDir}/src/feature/index.ts`,
      "export function run() { return 1; }\n",
    );

    await expect(
      engine.apply({
        analysis,
        baseUrl: "https://github.com/example/base.git",
        sourceUrl: "https://github.com/example/source.git",
        features: analysis.features,
        options: {
          overwriteExisting: false,
          mergeDependencies: false,
          overwriteDependencyVersions: false,
          verifyBuild: false,
        },
      }),
    ).rejects.toThrow("base checkout was restored");
    expect(
      commands.some((command) => command.includes("reset --hard HEAD")),
    ).toBe(true);
  });
});
