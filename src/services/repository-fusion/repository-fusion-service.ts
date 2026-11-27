import { FUSION_ANALYZER_SCRIPT } from "./repository-fusion-analyzer-script";
import {
  parseFusionAnalysis,
  safeRelativePath,
  sanitizeCommandOutput,
  shellQuote,
  validateBranchName,
  validateRepositoryUrl,
} from "./repository-fusion-utils";
import type {
  FusionAnalysis,
  FusionApplyOptions,
  FusionApplyResult,
  FusionCommandSummary,
  FusionFeature,
  FusionGitState,
  FusionPreview,
  FusionProgress,
  FusionRunCommand,
  FusionStage,
} from "./repository-fusion-types";

export interface FusionAnalyzeInput {
  baseUrl: string;
  sourceUrl: string;
  baseBranch?: string;
  sourceBranch?: string;
}

export interface FusionApplyInput extends FusionAnalyzeInput {
  analysis: FusionAnalysis;
  features: FusionFeature[];
  options: FusionApplyOptions;
}

/**
 * The subset of the agent-server FileClient used by the engine. Using the
 * runtime file API for copying keeps the engine portable: the same code works
 * with a Linux agent-server, a Windows host, and a cloud runtime.
 */
export interface FusionFileClient {
  downloadFile(path: string): Promise<ArrayBuffer>;
  uploadFile(
    content: string | Blob,
    destinationPath: string,
    fileName: string,
  ): Promise<unknown>;
}

const ANALYZER_FILE = "analyze_repository_fusion.py";
const MAX_PREVIEW_CHARS = 180_000;
const MAX_DIFF_LINES = 900;

function stageMessage(stage: FusionStage): string {
  switch (stage) {
    case "cloning-base":
      return "Cloning the base repository";
    case "cloning-source":
      return "Cloning the source repository";
    case "analyzing":
      return "Analyzing files, symbols, imports, and dependencies";
    case "previewing":
      return "Building a change preview";
    case "applying":
      return "Applying selected features";
    case "verifying":
      return "Verifying the merged project";
    case "done":
      return "Completed";
    default:
      return "Ready";
  }
}

export class RepositoryFusionEngine {
  private session: string | null = null;
  private pythonBin: string | null = null;

  constructor(
    private readonly run: FusionRunCommand,
    private readonly fileClient: FusionFileClient,
    private readonly workingDir: string,
    private readonly onProgress: (progress: FusionProgress) => void = () => {},
  ) {}

  private progress(stage: FusionStage, message = stageMessage(stage)) {
    this.onProgress({ stage, message, at: Date.now() });
  }

  private async execute(
    command: string,
    cwd: string,
    timeout: number,
    label: string,
  ): Promise<{ stdout: string; stderr: string; exit_code: number }> {
    const result = await this.run(command, cwd, timeout);
    const stdout = sanitizeCommandOutput(result.stdout ?? "");
    const stderr = sanitizeCommandOutput(result.stderr ?? "");
    if (result.exit_code !== 0) {
      const detail = (stderr || stdout).trim();
      throw new Error(
        `${label} failed${detail ? `: ${detail.slice(0, 4_000)}` : "."}`,
      );
    }
    return { stdout, stderr, exit_code: result.exit_code };
  }

  async analyze(input: FusionAnalyzeInput): Promise<FusionAnalysis> {
    const baseError = validateRepositoryUrl(input.baseUrl);
    if (baseError) throw new Error(`Base repository: ${baseError}`);
    const sourceError = validateRepositoryUrl(input.sourceUrl);
    if (sourceError) throw new Error(`Source repository: ${sourceError}`);
    const baseBranchError = validateBranchName(input.baseBranch ?? "");
    if (baseBranchError) throw new Error(`Base branch: ${baseBranchError}`);
    const sourceBranchError = validateBranchName(input.sourceBranch ?? "");
    if (sourceBranchError)
      throw new Error(`Source branch: ${sourceBranchError}`);
    if (
      input.baseUrl.trim() === input.sourceUrl.trim() &&
      (input.baseBranch ?? "") === (input.sourceBranch ?? "")
    ) {
      throw new Error("Choose two different repositories or branches.");
    }

    const python = await this.pythonBinary();
    this.session = `fusion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const root = `.openhands/fusion/${this.session}`;
    const baseDir = `${root}/base`;
    const sourceDir = `${root}/source`;

    this.progress("cloning-base");
    await this.ensureDirectory(root);
    await this.clone(input.baseUrl, input.baseBranch, baseDir);
    this.progress("cloning-source");
    await this.clone(input.sourceUrl, input.sourceBranch, sourceDir);

    this.progress("analyzing");
    await this.writeAnalyzer(root);
    const analyzerPath = `${root}/${ANALYZER_FILE}`;
    const result = await this.execute(
      this.pythonCommand(python, analyzerPath, [baseDir, sourceDir]),
      this.workingDir,
      240,
      "Repository analysis",
    );
    const analysis = parseFusionAnalysis(result.stdout, {
      session: this.session,
      workingDir: this.workingDir,
      baseDir,
      sourceDir,
    });
    this.progress("ready");
    return analysis;
  }

  private async clone(url: string, branch: string | undefined, target: string) {
    const branchArg = branch?.trim()
      ? ` --branch ${shellQuote(branch.trim())} --single-branch`
      : "";
    await this.execute(
      `git clone --depth 1 --no-tags${branchArg} ${shellQuote(url.trim())} ${shellQuote(target)}`,
      this.workingDir,
      300,
      `Clone ${target.split("/").pop() ?? target}`,
    );
  }

  private async writeAnalyzer(root: string) {
    await this.ensureDirectory(root);
    await this.fileClient.uploadFile(
      FUSION_ANALYZER_SCRIPT,
      this.runtimePath(`${root}/${ANALYZER_FILE}`),
      ANALYZER_FILE,
    );
  }

  async preview(
    analysis: FusionAnalysis,
    features: FusionFeature[],
  ): Promise<FusionPreview> {
    this.progress("previewing");
    const files = selectedFileMap(features);
    const candidates = [...files.keys()]
      .sort()
      .map((relative) => safeRelativePath(relative))
      .filter((safe): safe is string => safe !== null);
    const entries = await mapLimit(candidates, 8, async (safe) => {
      const original = await this.readTextOrNull(`${analysis.baseDir}/${safe}`);
      const modified = await this.readTextOrNull(
        `${analysis.sourceDir}/${safe}`,
      );
      return { safe, original, modified };
    });
    const parts: string[] = [];
    const statuses: FusionPreview["files"] = [];
    let length = 0;
    for (const { safe, original, modified } of entries) {
      if (modified === null) continue;
      statuses.push({
        path: safe,
        status: original === null ? "new" : "modified",
      });
      const part =
        original === modified
          ? `--- ${safe}\n+++ ${safe}\n(unchanged)\n`
          : buildDiff(safe, original ?? "", modified);
      parts.push(part);
      length += part.length + 1;
      if (length > MAX_PREVIEW_CHARS) break;
    }
    this.progress("ready");
    return {
      text:
        parts.join("\n").slice(0, MAX_PREVIEW_CHARS) ||
        "No file changes were selected.",
      files: statuses,
    };
  }

  async apply(input: FusionApplyInput): Promise<FusionApplyResult> {
    const { analysis, features, options } = input;
    this.progress("applying");
    const files = selectedFileMap(features);
    const applied: string[] = [];
    const skipped: string[] = [];
    const backups: string[] = [];
    const backupFiles: Record<string, string> = {};
    const backupRoot = `.openhands/fusion/${analysis.session}/backup`;
    const candidates = [...files.keys()]
      .sort()
      .map((relative) => ({ relative, safe: safeRelativePath(relative) }));

    try {
      const outcomes = await mapLimit(
        candidates,
        6,
        async ({ relative, safe }) => {
          if (!safe) {
            return { kind: "skipped" as const, relative, backup: null };
          }
          const target = `${analysis.baseDir}/${safe}`;
          const source = `${analysis.sourceDir}/${safe}`;
          const exists = (await this.readTextOrNull(target)) !== null;
          const overwrite =
            options.overwriteExisting ||
            options.overwriteFiles?.includes(safe) === true;
          if (exists && !overwrite) {
            return { kind: "skipped" as const, relative: safe, backup: null };
          }
          let backup: string | null = null;
          if (exists) {
            backup = `${backupRoot}/${safe}`;
            await this.copyFile(target, backup);
          }
          await this.copyFile(source, target);
          return { kind: "applied" as const, relative: safe, backup };
        },
      );

      for (const outcome of outcomes) {
        if (outcome.kind === "applied") {
          applied.push(outcome.relative);
          if (outcome.backup) {
            backups.push(outcome.backup);
            backupFiles[outcome.relative] = outcome.backup;
          }
        } else {
          skipped.push(outcome.relative);
        }
      }
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : String(caught);
      let restored = false;
      try {
        await this.resetWorkspace(analysis);
        restored = true;
      } catch {
        // The original error is more useful than a secondary reset failure.
      }
      throw new Error(
        `Applying features failed${restored ? " and the base checkout was restored" : ""}: ${reason}`,
      );
    }

    let dependencyResult: {
      added: Record<string, string>;
      conflicts: FusionApplyResult["dependencyConflicts"];
    };
    try {
      dependencyResult = options.mergeDependencies
        ? await this.mergeDependencies(analysis, options, features)
        : { added: {}, conflicts: [] };
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : String(caught);
      let restored = false;
      try {
        await this.resetWorkspace(analysis);
        restored = true;
      } catch {
        // Preserve the original failure.
      }
      throw new Error(
        `Merging dependencies failed${restored ? " and the base checkout was restored" : ""}: ${reason}`,
      );
    }

    const verification: FusionApplyResult["verification"] = {
      install: null,
      build: null,
    };
    if (options.verifyBuild) {
      this.progress("verifying");
      if (await this.pathExists(`${analysis.baseDir}/package.json`)) {
        const packageManager = await this.detectPackageManager(
          analysis.baseDir,
        );
        if (Object.keys(dependencyResult.added).length > 0) {
          verification.install = await this.runSummary(
            packageManager === "npm"
              ? "npm install --ignore-scripts"
              : `${packageManager} install --ignore-scripts`,
            analysis.baseDir,
            480,
          );
        }
        const scripts = await this.readJson<{
          scripts?: Record<string, string>;
        }>(`${analysis.baseDir}/package.json`);
        if (scripts?.scripts?.build) {
          verification.build = await this.runSummary(
            packageManager === "npm"
              ? "npm run build"
              : `${packageManager} run build`,
            analysis.baseDir,
            480,
          );
        }
      }
    }

    const status = await this.run(
      `git -C ${shellQuote(analysis.baseDir)} status --short --branch`,
      this.workingDir,
      30,
    );
    const diffStat = await this.run(
      `git -C ${shellQuote(analysis.baseDir)} diff --stat`,
      this.workingDir,
      30,
    );
    this.progress("done");
    return {
      applied,
      skipped,
      backups,
      backupFiles,
      dependenciesAdded: dependencyResult.added,
      dependencyConflicts: dependencyResult.conflicts,
      verification,
      status: sanitizeCommandOutput(status.stdout || status.stderr),
      diffStat: sanitizeCommandOutput(diffStat.stdout || diffStat.stderr),
    };
  }

  async restoreBackups(
    analysis: FusionAnalysis,
    backupFiles: Record<string, string>,
  ): Promise<string[]> {
    const backupRoot = `.openhands/fusion/${analysis.session}/backup`;
    const entries = Object.entries(backupFiles);
    if (entries.length === 0) return [];
    return mapLimit(entries, 6, async ([relative, backup]) => {
      const safe = safeRelativePath(relative);
      if (!safe) throw new Error(`Invalid backup target: ${relative}`);
      if (backup !== `${backupRoot}/${safe}`) {
        throw new Error(`Invalid backup path for ${safe}`);
      }
      await this.copyFile(backup, `${analysis.baseDir}/${safe}`);
      return safe;
    });
  }

  async discardChanges(analysis: FusionAnalysis): Promise<string> {
    await this.resetWorkspace(analysis);
    const status = await this.run(
      `git -C ${shellQuote(analysis.baseDir)} status --short --branch`,
      this.workingDir,
      30,
    );
    return sanitizeCommandOutput(status.stdout || status.stderr).trim();
  }

  private async resetWorkspace(analysis: FusionAnalysis): Promise<void> {
    const cwd = shellQuote(analysis.baseDir);
    await this.execute(
      `git -C ${cwd} reset --hard HEAD && git -C ${cwd} clean -fd`,
      this.workingDir,
      60,
      "Restore base checkout",
    );
  }

  private async mergeDependencies(
    analysis: FusionAnalysis,
    options: FusionApplyOptions,
    features: FusionFeature[],
  ): Promise<{
    added: Record<string, string>;
    conflicts: FusionApplyResult["dependencyConflicts"];
  }> {
    const basePackage = await this.readJson<Record<string, unknown>>(
      `${analysis.baseDir}/package.json`,
    );
    const sourcePackage = await this.readJson<Record<string, unknown>>(
      `${analysis.sourceDir}/package.json`,
    );
    if (!basePackage || !sourcePackage) return { added: {}, conflicts: [] };
    const baseDeps = asRecord(basePackage.dependencies);
    const sourceDeps = asRecord(sourcePackage.dependencies);
    const requested = new Set(
      features.flatMap((feature) => Object.keys(feature.externalDependencies)),
    );
    const added: Record<string, string> = {};
    const conflicts: FusionApplyResult["dependencyConflicts"] = [];
    for (const [name, sourceVersion] of Object.entries(sourceDeps)) {
      if (requested.size > 0 && !requested.has(name)) continue;
      const baseVersion = baseDeps[name];
      if (!baseVersion) {
        baseDeps[name] = sourceVersion;
        added[name] = sourceVersion;
      } else if (baseVersion !== sourceVersion) {
        conflicts.push({ name, base: baseVersion, source: sourceVersion });
        if (options.overwriteDependencyVersions) {
          baseDeps[name] = sourceVersion;
          added[name] = sourceVersion;
        }
      }
    }
    basePackage.dependencies = baseDeps;
    await this.writeText(
      `${analysis.baseDir}/package.json`,
      `${JSON.stringify(basePackage, null, 2)}\n`,
    );
    return { added, conflicts };
  }

  private async runSummary(
    command: string,
    cwd: string,
    timeout: number,
  ): Promise<FusionCommandSummary> {
    const result = await this.run(command, cwd, timeout);
    return {
      command,
      exitCode: result.exit_code,
      output: sanitizeCommandOutput(
        `${result.stdout ?? ""}${result.stderr ? `\n${result.stderr}` : ""}`.trim(),
      ).slice(0, 30_000),
    };
  }

  async gitState(analysis: FusionAnalysis): Promise<FusionGitState> {
    const cwd = analysis.baseDir;
    const branch = await this.run(
      `git -C ${shellQuote(cwd)} rev-parse --abbrev-ref HEAD`,
      this.workingDir,
      20,
    );
    const status = await this.run(
      `git -C ${shellQuote(cwd)} status --short --branch`,
      this.workingDir,
      20,
    );
    const remotes = await this.run(
      `git -C ${shellQuote(cwd)} remote -v`,
      this.workingDir,
      20,
    );
    const lastCommit = await this.run(
      `git -C ${shellQuote(cwd)} log -1 --oneline`,
      this.workingDir,
      20,
    );
    const history = await this.run(
      `git -C ${shellQuote(cwd)} log -20 --oneline`,
      this.workingDir,
      20,
    );
    const branches = await this.run(
      `git -C ${shellQuote(cwd)} branch --all --no-color`,
      this.workingDir,
      20,
    );
    const aheadBehind = await this.run(
      `git -C ${shellQuote(cwd)} rev-list --left-right --count @{upstream}...HEAD`,
      this.workingDir,
      20,
    );
    const diff = await this.run(
      `git -C ${shellQuote(cwd)} diff --no-color --unified=2`,
      this.workingDir,
      30,
    );
    const conflicts = await this.run(
      `git -C ${shellQuote(cwd)} diff --name-only --diff-filter=U`,
      this.workingDir,
      20,
    );
    return {
      branch: sanitizeCommandOutput(branch.stdout).trim(),
      status: sanitizeCommandOutput(status.stdout || status.stderr).trim(),
      remotes: sanitizeCommandOutput(remotes.stdout).trim(),
      lastCommit: sanitizeCommandOutput(lastCommit.stdout).trim(),
      history: sanitizeCommandOutput(history.stdout).trim(),
      branches: sanitizeCommandOutput(branches.stdout).trim(),
      aheadBehind:
        aheadBehind.exit_code === 0
          ? sanitizeCommandOutput(aheadBehind.stdout).trim()
          : "",
      diff: sanitizeCommandOutput(diff.stdout || diff.stderr)
        .trim()
        .slice(0, 40_000),
      conflictFiles: sanitizeCommandOutput(conflicts.stdout)
        .split(/\r?\n/)
        .map((file) => file.trim())
        .filter(Boolean),
    };
  }

  async gitAction(
    analysis: FusionAnalysis,
    action:
      | "fetch"
      | "pull"
      | "push"
      | "status"
      | "commit"
      | "create-branch"
      | "checkout"
      | "merge",
    value?: string,
  ): Promise<string> {
    const cwd = analysis.baseDir;
    if (action === "pull") {
      const dirty = await this.run(
        `git -C ${shellQuote(cwd)} status --porcelain`,
        this.workingDir,
        30,
      );
      if (dirty.exit_code === 0 && dirty.stdout.trim()) {
        throw new Error(
          "The base checkout has local changes. Commit or discard them before pulling.",
        );
      }
    }
    let command: string;
    switch (action) {
      case "fetch":
        command = `git -C ${shellQuote(cwd)} fetch --all --prune`;
        break;
      case "pull":
        command = `git -C ${shellQuote(cwd)} pull --ff-only`;
        break;
      case "push":
        command = `git -C ${shellQuote(cwd)} push origin HEAD`;
        break;
      case "commit":
        command = `git -C ${shellQuote(cwd)} add -A && git -C ${shellQuote(cwd)} commit -m ${shellQuote(value?.trim() || "Apply repository feature fusion")}`;
        break;
      case "create-branch": {
        const branchError = validateBranchName(value ?? "");
        if (branchError) throw new Error(branchError);
        command = `git -C ${shellQuote(cwd)} checkout -b ${shellQuote(value!.trim())}`;
        break;
      }
      case "checkout": {
        const branchError = validateBranchName(value ?? "");
        if (branchError) throw new Error(branchError);
        command = `git -C ${shellQuote(cwd)} checkout ${shellQuote(value!.trim())}`;
        break;
      }
      case "merge": {
        const branchError = validateBranchName(value ?? "");
        if (branchError) throw new Error(branchError);
        command = `git -C ${shellQuote(cwd)} merge --no-edit ${shellQuote(value!.trim())}`;
        break;
      }
      default:
        command = `git -C ${shellQuote(cwd)} status --short --branch`;
    }
    const result = await this.execute(
      command,
      this.workingDir,
      120,
      `Git ${action}`,
    );
    return sanitizeCommandOutput(
      `${result.stdout}${result.stderr ? `\n${result.stderr}` : ""}`,
    ).trim();
  }

  private async pythonBinary(): Promise<string> {
    if (this.pythonBin) return this.pythonBin;
    for (const candidate of ["python3", "python"]) {
      try {
        const result = await this.run(
          `${candidate} --version`,
          this.workingDir,
          15,
        );
        if (result.exit_code === 0) {
          this.pythonBin = candidate;
          return candidate;
        }
      } catch {
        // Try the next interpreter name.
      }
    }
    throw new Error(
      "Python 3 is required to analyze repositories, but neither python3 nor python was found.",
    );
  }

  private pythonCommand(
    binary: string,
    script: string,
    args: string[],
  ): string {
    return [binary, shellQuote(script), ...args.map(shellQuote)].join(" ");
  }

  private async ensureDirectory(path: string): Promise<void> {
    const python = await this.pythonBinary();
    await this.execute(
      `${python} -c "import os,sys; os.makedirs(sys.argv[1], exist_ok=True)" ${shellQuote(path)}`,
      this.workingDir,
      30,
      "Create fusion workspace",
    );
  }

  private runtimePath(path: string): string {
    if (path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path)) return path;
    const base = this.workingDir.replaceAll("\\", "/").replace(/\/+$/, "");
    if (!base || !(base.startsWith("/") || /^[A-Za-z]:\//.test(base))) {
      return path;
    }
    return `${base}/${path}`;
  }

  private async readTextOrNull(path: string): Promise<string | null> {
    try {
      const data = await this.fileClient.downloadFile(this.runtimePath(path));
      return new TextDecoder().decode(data);
    } catch {
      return null;
    }
  }

  private async readJson<T>(path: string): Promise<T | null> {
    const text = await this.readTextOrNull(path);
    if (!text) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  private async writeText(path: string, content: string): Promise<void> {
    await this.ensureDirectory(dirname(path));
    await this.fileClient.uploadFile(
      content,
      this.runtimePath(path),
      basename(path),
    );
  }

  private async copyFile(source: string, target: string): Promise<void> {
    const data = await this.fileClient.downloadFile(source);
    await this.ensureDirectory(dirname(target));
    await this.fileClient.uploadFile(
      new Blob([data]),
      this.runtimePath(target),
      basename(target),
    );
  }

  private async pathExists(path: string): Promise<boolean> {
    return (await this.readTextOrNull(path)) !== null;
  }

  private async detectPackageManager(
    directory: string,
  ): Promise<"npm" | "pnpm" | "yarn" | "bun"> {
    const packageJson = await this.readJson<{ packageManager?: unknown }>(
      `${directory}/package.json`,
    );
    const declared = packageJson?.packageManager;
    if (typeof declared === "string") {
      const name = declared.split("@")[0];
      if (
        name === "npm" ||
        name === "pnpm" ||
        name === "yarn" ||
        name === "bun"
      ) {
        return name;
      }
    }
    for (const [lockfile, manager] of [
      ["pnpm-lock.yaml", "pnpm"],
      ["yarn.lock", "yarn"],
      ["bun.lockb", "bun"],
      ["bun.lock", "bun"],
    ] as const) {
      if (await this.pathExists(`${directory}/${lockfile}`)) return manager;
    }
    return "npm";
  }
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  let failure: unknown;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (!failed) {
        const index = next;
        next += 1;
        if (index >= items.length) return;
        try {
          results[index] = await mapper(items[index], index);
        } catch (caught) {
          if (!failed) {
            failed = true;
            failure = caught;
          }
        }
      }
    }),
  );
  if (failed) throw failure;
  return results;
}

function selectedFileMap(features: FusionFeature[]): Map<string, true> {
  const map = new Map<string, true>();
  for (const feature of features) {
    for (const file of [...feature.files, ...feature.extraFiles]) {
      const safe = safeRelativePath(file);
      if (safe) map.set(safe, true);
    }
  }
  return map;
}

function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index >= 0 ? path.slice(0, index) : ".";
}

function basename(path: string): string {
  const index = path.lastIndexOf("/");
  return index >= 0 ? path.slice(index + 1) : path;
}

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => typeof entry === "string")
      .map(([key, entry]) => [key, String(entry)]),
  );
}

function buildDiff(path: string, original: string, modified: string): string {
  if (original.includes("\0") || modified.includes("\0")) {
    return `--- ${path}\n+++ ${path}\n(binary file changed)\n`;
  }
  const before = original.split(/\r?\n/);
  const after = modified.split(/\r?\n/);
  const header = `--- base/${path}\n+++ source/${path}\n`;
  if (before.length > MAX_DIFF_LINES || after.length > MAX_DIFF_LINES) {
    return `${header}@@ full replacement @@\n${before
      .slice(0, MAX_DIFF_LINES)
      .map((line) => `-${line}`)
      .join("\n")}\n${after
      .slice(0, MAX_DIFF_LINES)
      .map((line) => `+${line}`)
      .join("\n")}\n`;
  }
  const rows = diffLines(before, after);
  return `${header}${rows.join("\n")}\n`;
}

/** Line diff with a bounded LCS table; falls back to replacement for large files. */
function diffLines(before: string[], after: string[]): string[] {
  const n = before.length;
  const m = after.length;
  if (n * m > 250_000) {
    return [
      ...before.map((line) => `-${line}`),
      ...after.map((line) => `+${line}`),
    ];
  }
  const table = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] =
        before[i] === after[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const rows: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      rows.push(` ${before[i]}`);
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      rows.push(`-${before[i]}`);
      i += 1;
    } else {
      rows.push(`+${after[j]}`);
      j += 1;
    }
  }
  while (i < n) {
    rows.push(`-${before[i]}`);
    i += 1;
  }
  while (j < m) {
    rows.push(`+${after[j]}`);
    j += 1;
  }
  return rows;
}
