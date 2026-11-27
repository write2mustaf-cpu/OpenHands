import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileClient } from "@openhands/typescript-client/clients";
import {
  ArrowRightLeft,
  CheckCircle2,
  CircleAlert,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitMerge,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Typography } from "#/ui/typography";
import { BrandButton } from "#/components/features/settings/brand-button";
import { cn } from "#/utils/utils";
import { statusToneBannerClassName } from "#/utils/status-tone-classes";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useActiveBackend } from "#/contexts/active-backend-context";
import AgentServerRuntimeService from "#/api/runtime-service/agent-server-runtime-service";
import { DEFAULT_WORKING_DIR } from "#/api/agent-server-config";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { settingsLikeMainScrollClassName } from "#/utils/settings-like-page-layout-classes";
import { RepositoryFusionEngine } from "#/services/repository-fusion/repository-fusion-service";
import type {
  FusionAnalysis,
  FusionApplyResult,
  FusionFeature,
  FusionGitState,
  FusionPreview,
  FusionProgress,
} from "#/services/repository-fusion/repository-fusion-types";
import {
  getRepositoryFusionCopy,
  type RepositoryFusionCopy,
} from "./repository-fusion-copy";

const inputClassName =
  "w-full rounded-lg border border-border bg-base-secondary px-3 py-2 text-sm text-contrast outline-none transition-colors placeholder:text-muted focus:border-primary";

const FUSION_INPUTS_KEY = "openhands.repository-fusion.inputs.v1";

interface FusionInputs {
  baseUrl: string;
  sourceUrl: string;
  baseBranch: string;
  sourceBranch: string;
}

function loadFusionInputs(): FusionInputs {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(FUSION_INPUTS_KEY) ?? "{}",
    );
    const record = parsed as Record<string, unknown>;
    return {
      baseUrl: typeof record.baseUrl === "string" ? record.baseUrl : "",
      sourceUrl: typeof record.sourceUrl === "string" ? record.sourceUrl : "",
      baseBranch:
        typeof record.baseBranch === "string" ? record.baseBranch : "",
      sourceBranch:
        typeof record.sourceBranch === "string" ? record.sourceBranch : "",
    };
  } catch {
    return { baseUrl: "", sourceUrl: "", baseBranch: "", sourceBranch: "" };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function languageList(languages: Record<string, number>): string {
  return Object.entries(languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, count]) => `${name} (${count})`)
    .join(" · ");
}

function RepoCard({
  title,
  repo,
  copy,
}: {
  title: string;
  repo: FusionAnalysis["base"];
  copy: RepositoryFusionCopy;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <Typography.H3>{title}</Typography.H3>
        <span className="rounded-full border border-border px-2 py-0.5 text-2xs text-muted">
          {repo.name}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <dt className="text-muted">{copy.files}</dt>
          <dd className="font-medium text-contrast">{repo.fileCount}</dd>
        </div>
        <div>
          <dt className="text-muted">{copy.package}</dt>
          <dd
            className="truncate font-medium text-contrast"
            title={repo.packageName ?? ""}
          >
            {repo.packageName ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{copy.branch}</dt>
          <dd className="truncate font-mono text-contrast">
            {repo.branch || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{copy.commit}</dt>
          <dd className="font-mono text-contrast">{repo.commit || "—"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted">{copy.languages}</dt>
          <dd className="text-contrast">
            {languageList(repo.languages) || "—"}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted">{copy.size}</dt>
          <dd className="text-contrast">{formatBytes(repo.totalBytes)}</dd>
        </div>
      </dl>
    </section>
  );
}

function stageLabel(
  stage: FusionProgress["stage"],
  copy: RepositoryFusionCopy,
): string {
  switch (stage) {
    case "cloning-base":
      return copy.stageCloningBase;
    case "cloning-source":
      return copy.stageCloningSource;
    case "analyzing":
      return copy.stageAnalyzing;
    case "applying":
      return copy.stageApplying;
    case "verifying":
      return copy.stageVerifying;
    case "previewing":
      return copy.previewing;
    case "error":
      return copy.error;
    case "done":
      return copy.stageDone;
    default:
      return copy.stageReady;
  }
}

function StageRail({
  progress,
  copy,
}: {
  progress: FusionProgress[];
  copy: RepositoryFusionCopy;
}) {
  const steps = [
    { stage: "cloning-base", label: copy.stageCloningBase },
    { stage: "cloning-source", label: copy.stageCloningSource },
    { stage: "analyzing", label: copy.stageAnalyzing },
    { stage: "ready", label: copy.stageReady },
  ] as const;
  const reached = new Set(progress.map((entry) => entry.stage));
  const percent = Math.round((reached.size / steps.length) * 100);
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="fusion-progress"
    >
      {steps.map((step) => {
        const active = reached.has(step.stage);
        return (
          <span
            key={step.stage}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs",
              active
                ? "border-feedback-success/30 bg-feedback-success/10 text-feedback-success"
                : "border-border text-muted",
            )}
          >
            {active ? (
              <CheckCircle2 className="size-3" aria-hidden />
            ) : (
              <span className="size-1.5 rounded-full bg-current" aria-hidden />
            )}
            {step.label}
          </span>
        );
      })}
      <span className="text-2xs text-muted">{percent}%</span>
    </div>
  );
}

function FeatureRow({
  feature,
  checked,
  onToggle,
  excludedFiles,
  onToggleFile,
  overwriteFiles,
  onToggleOverwrite,
  overwriteExisting,
  copy,
}: {
  feature: FusionFeature;
  checked: boolean;
  onToggle: () => void;
  excludedFiles: Set<string>;
  onToggleFile: (path: string) => void;
  overwriteFiles: Set<string>;
  onToggleOverwrite: (path: string) => void;
  overwriteExisting: boolean;
  copy: RepositoryFusionCopy;
}) {
  const [showAllFiles, setShowAllFiles] = useState(false);
  const allFiles = [...feature.files, ...feature.extraFiles];
  const visibleFiles = showAllFiles ? allFiles : allFiles.slice(0, 60);
  const conflictCount =
    feature.conflictFiles.length + feature.symbolConflicts.length;
  return (
    <li className="rounded-xl border border-border bg-base-secondary/40">
      <label className="flex cursor-pointer items-start gap-3 p-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-1 size-4 accent-primary"
          aria-label={`${copy.features}: ${feature.name}`}
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium text-contrast">
              {feature.name}
            </span>
            <span className="rounded-full border border-border px-1.5 py-0.5 text-2xs text-muted">
              {copy.filesCount(feature.fileCount)}
            </span>
            {feature.sharedWithBase ? (
              <span className="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-2xs text-primary">
                {copy.shared}
              </span>
            ) : null}
            {conflictCount > 0 ? (
              <span className="rounded-full border border-feedback-warning/30 bg-feedback-warning/10 px-1.5 py-0.5 text-2xs text-feedback-warning">
                {copy.conflicts}: {conflictCount}
              </span>
            ) : null}
          </span>
          <span className="mt-1 block truncate font-mono text-2xs text-muted">
            {feature.path}
          </span>
          <span className="mt-1 block line-clamp-2 text-xs text-muted">
            {feature.description}
          </span>
        </span>
      </label>
      <details className="border-t border-border/60 px-3 py-2 text-xs text-muted">
        <summary className="cursor-pointer select-none text-muted hover:text-contrast">
          {copy.dependencies} · {copy.files}
        </summary>
        <div className="mt-2 space-y-2">
          <div>
            <span className="font-medium text-contrast">{copy.files}:</span>
            <ul className="mt-1 space-y-1">
              {visibleFiles.map((file) => (
                <li key={file}>
                  <label className="flex items-start gap-2 font-mono text-2xs">
                    <input
                      type="checkbox"
                      checked={!excludedFiles.has(file)}
                      onChange={() => onToggleFile(file)}
                      className="mt-0.5 accent-primary"
                    />
                    <span className="break-all">{file}</span>
                    {!overwriteExisting &&
                    feature.conflictFiles.includes(file) ? (
                      <span className="ms-auto flex shrink-0 items-center gap-1 text-2xs text-feedback-warning">
                        <input
                          type="checkbox"
                          checked={overwriteFiles.has(file)}
                          onClick={(event) => event.stopPropagation()}
                          onChange={() => onToggleOverwrite(file)}
                          className="accent-primary"
                          aria-label={`${copy.overwriteFile}: ${file}`}
                        />
                        {copy.overwriteFile}
                      </span>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
            {allFiles.length > 60 ? (
              <button
                type="button"
                className="mt-1 text-2xs text-primary hover:underline"
                onClick={() => setShowAllFiles((previous) => !previous)}
              >
                {showAllFiles ? copy.showLessFiles : copy.showAllFiles}
              </button>
            ) : null}
          </div>
          {Object.keys(feature.externalDependencies).length > 0 ? (
            <div>
              <span className="font-medium text-contrast">
                {copy.dependencies}:
              </span>{" "}
              {Object.entries(feature.externalDependencies)
                .map(([name, version]) => `${name}@${version}`)
                .join(", ")}
            </div>
          ) : null}
          {feature.symbols.length > 0 ? (
            <div>
              <span className="font-medium text-contrast">{copy.symbols}:</span>{" "}
              {feature.symbols
                .slice(0, 20)
                .map((symbol) => symbol.name)
                .join(", ")}
              {feature.symbols.length > 20 ? "…" : ""}
            </div>
          ) : null}
          {feature.conflictFiles.length > 0 ? (
            <div className="text-feedback-warning">
              <span className="font-medium">{copy.conflictFiles}:</span>{" "}
              {feature.conflictFiles.join(", ")}
            </div>
          ) : null}
          {feature.symbolConflicts.length > 0 ? (
            <div className="text-feedback-warning">
              <span className="font-medium">{copy.symbolConflicts}:</span>{" "}
              {feature.symbolConflicts.join(", ")}
            </div>
          ) : null}
        </div>
      </details>
    </li>
  );
}

export default function RepositoryFusionPage() {
  const { i18n } = useTranslation("openhands");
  const copy = useMemo(
    () => getRepositoryFusionCopy(i18n?.language ?? "en"),
    [i18n?.language],
  );
  const { data: conversation } = useActiveConversation();
  const { backend } = useActiveBackend();
  const isCloud = backend.kind === "cloud";
  const conversationUrl = conversation?.conversation_url;
  const sessionApiKey = conversation?.session_api_key;
  const conversationId = conversation?.id;
  const workingDir =
    conversation?.workspace?.working_dir?.trim() || DEFAULT_WORKING_DIR;
  const canRun = !isCloud || !!conversationUrl;

  const [baseUrl, setBaseUrl] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [baseBranch, setBaseBranch] = useState("");
  const [sourceBranch, setSourceBranch] = useState("");
  const [inputsLoaded, setInputsLoaded] = useState(false);
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [analysis, setAnalysis] = useState<FusionAnalysis | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [excludedFiles, setExcludedFiles] = useState<Set<string>>(new Set());
  const [overwriteFiles, setOverwriteFiles] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [progress, setProgress] = useState<FusionProgress[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FusionPreview | null>(null);
  const [result, setResult] = useState<FusionApplyResult | null>(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [mergeDependencies, setMergeDependencies] = useState(true);
  const [overwriteDependencyVersions, setOverwriteDependencyVersions] =
    useState(false);
  const [verifyBuild, setVerifyBuild] = useState(false);
  const [gitState, setGitState] = useState<FusionGitState | null>(null);
  const [gitOutput, setGitOutput] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [branchName, setBranchName] = useState("");

  useEffect(() => {
    const saved = loadFusionInputs();
    setBaseUrl(saved.baseUrl);
    setSourceUrl(saved.sourceUrl);
    setBaseBranch(saved.baseBranch);
    setSourceBranch(saved.sourceBranch);
    setInputsLoaded(true);
  }, []);

  useEffect(() => {
    if (!inputsLoaded) return;
    try {
      window.localStorage.setItem(
        FUSION_INPUTS_KEY,
        JSON.stringify({ baseUrl, sourceUrl, baseBranch, sourceBranch }),
      );
    } catch {
      // Storage may be unavailable in private or embedded contexts.
    }
  }, [baseBranch, baseUrl, inputsLoaded, sourceBranch, sourceUrl]);

  const fileClient = useMemo(
    () =>
      new FileClient(
        getAgentServerClientOptions({
          conversationUrl,
          sessionApiKey,
          conversationId,
          workingDir,
        }),
      ),
    [conversationId, conversationUrl, sessionApiKey, workingDir],
  );

  const engine = useMemo(
    () =>
      new RepositoryFusionEngine(
        (command, cwd, timeout) =>
          AgentServerRuntimeService.executeCommand(
            conversationUrl,
            sessionApiKey,
            command,
            cwd,
            timeout,
            conversationId,
          ),
        fileClient,
        workingDir,
        (entry) => setProgress((previous) => [...previous, entry]),
      ),
    [conversationId, conversationUrl, fileClient, sessionApiKey, workingDir],
  );

  const refreshGit = useCallback(async () => {
    if (!analysis) return;
    try {
      setGitState(await engine.gitState(analysis));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    }
  }, [analysis, engine, copy.error]);

  const handleReset = () => {
    if (busy) return;
    setAnalysis(null);
    setPreview(null);
    setResult(null);
    setGitState(null);
    setGitOutput("");
    setError(null);
    setProgress([]);
    setSelected(new Set());
    setExcludedFiles(new Set());
    setOverwriteFiles(new Set());
    setSearch("");
    setConflictsOnly(false);
    setCommitMessage("");
    setBranchName("");
  };

  const handleAnalyze = async () => {
    setBusy(true);
    setError(null);
    setAnalysis(null);
    setPreview(null);
    setResult(null);
    setGitState(null);
    setProgress([]);
    setExcludedFiles(new Set());
    setOverwriteFiles(new Set());
    try {
      const next = await engine.analyze({
        baseUrl,
        sourceUrl,
        baseBranch: baseBranch || undefined,
        sourceBranch: sourceBranch || undefined,
      });
      setAnalysis(next);
      setSelected(new Set(next.features.map((feature) => feature.id)));
      setGitState(await engine.gitState(next));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    } finally {
      setBusy(false);
    }
  };

  const selectedFeatures = useMemo(
    () =>
      analysis?.features.filter((feature) => selected.has(feature.id)) ?? [],
    [analysis, selected],
  );

  const effectiveFeatures = useMemo(
    () =>
      selectedFeatures
        .map((feature) => ({
          ...feature,
          files: feature.files.filter((file) => !excludedFiles.has(file)),
          extraFiles: feature.extraFiles.filter(
            (file) => !excludedFiles.has(file),
          ),
        }))
        .filter(
          (feature) => feature.files.length + feature.extraFiles.length > 0,
        ),
    [excludedFiles, selectedFeatures],
  );

  const branchSuggestions = useMemo(() => {
    if (!gitState?.branches) return [];
    const seen = new Set<string>();
    for (const line of gitState.branches.split(/\r?\n/)) {
      const name = line
        .replace(/^\*\s*/, "")
        .trim()
        .replace(/^remotes\/[^/]+\//, "");
      if (name && name !== "HEAD" && !name.includes("->")) seen.add(name);
    }
    return [...seen].sort();
  }, [gitState]);

  const visibleFeatures = useMemo(() => {
    if (!analysis) return [];
    const query = search.trim().toLowerCase();
    return analysis.features.filter((feature) => {
      if (
        conflictsOnly &&
        feature.conflictFiles.length === 0 &&
        feature.symbolConflicts.length === 0
      ) {
        return false;
      }
      if (!query) return true;
      return (
        feature.name.toLowerCase().includes(query) ||
        feature.path.toLowerCase().includes(query) ||
        feature.files.some((file) => file.toLowerCase().includes(query)) ||
        feature.symbols.some((symbol) =>
          symbol.name.toLowerCase().includes(query),
        )
      );
    });
  }, [analysis, conflictsOnly, search]);

  const handlePreview = async () => {
    if (!analysis || effectiveFeatures.length === 0) {
      setError(copy.selectAtLeastOne);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setPreview(await engine.preview(analysis, effectiveFeatures));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    if (!analysis || effectiveFeatures.length === 0) {
      setError(copy.selectAtLeastOne);
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const next = await engine.apply({
        analysis,
        baseUrl,
        sourceUrl,
        features: effectiveFeatures,
        options: {
          overwriteExisting,
          overwriteFiles: [...overwriteFiles],
          mergeDependencies,
          overwriteDependencyVersions,
          verifyBuild,
        },
      });
      setResult(next);
      await refreshGit();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    } finally {
      setBusy(false);
    }
  };

  const handleGit = async (
    action:
      | "fetch"
      | "pull"
      | "push"
      | "commit"
      | "create-branch"
      | "checkout"
      | "merge",
    value?: string,
  ) => {
    if (!analysis) return;
    setBusy(true);
    setError(null);
    try {
      setGitOutput(await engine.gitAction(analysis, action, value));
      await refreshGit();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (!analysis || !window.confirm(copy.confirmDiscard)) return;
    setBusy(true);
    setError(null);
    try {
      const status = await engine.discardChanges(analysis);
      setResult(null);
      setPreview(null);
      setGitOutput(`${copy.discarded}\n${status}`.trim());
      await refreshGit();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = () => {
    if (!analysis) return;
    const lines = [
      `# ${copy.title}`,
      "",
      `${copy.baseUrl}: ${baseUrl || analysis.base.name}`,
      `${copy.sourceUrl}: ${sourceUrl || analysis.source.name}`,
      `${copy.branch}: ${analysis.base.branch} → ${analysis.source.branch}`,
      `${copy.commit}: ${analysis.base.commit} → ${analysis.source.commit}`,
      "",
      `## ${copy.features} (${effectiveFeatures.length}/${analysis.features.length})`,
      ...effectiveFeatures.map(
        (feature) =>
          `- ${feature.name} (${feature.path}) — ${copy.filesCount(feature.files.length + feature.extraFiles.length)}`,
      ),
      "",
      `## ${copy.conflicts}`,
      `${copy.conflictFiles}: ${analysis.conflicts.files.length}`,
      `${copy.symbolConflicts}: ${analysis.conflicts.symbols.length}`,
      `${copy.dependencies}: ${analysis.conflicts.dependencies.length}`,
    ];
    if (result) {
      lines.push(
        "",
        `## ${copy.applied} (${result.applied.length})`,
        ...result.applied.map((file) => `- ${file}`),
        "",
        `## ${copy.skipped} (${result.skipped.length})`,
        ...result.skipped.map((file) => `- ${file}`),
        "",
        `## ${copy.backups} (${result.backups.length})`,
        ...result.backups.map((file) => `- ${file}`),
        "",
        `## ${copy.verification}`,
        `- ${copy.install}: ${result.verification.install?.command ?? copy.notRun} (${result.verification.install?.exitCode ?? "-"})`,
        `- ${copy.build}: ${result.verification.build?.command ?? copy.notRun} (${result.verification.build?.exitCode ?? "-"})`,
      );
    }
    try {
      const blob = new Blob([lines.join("\n")], {
        type: "text/markdown;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `repository-fusion-${analysis.session}.md`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setGitOutput(copy.reportExported);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    }
  };

  const handleRestoreBackups = async (files: Record<string, string>) => {
    if (!analysis || Object.keys(files).length === 0) return;
    const allBackups = result?.backupFiles ?? {};
    const confirmation =
      Object.keys(files).length === Object.keys(allBackups).length &&
      Object.keys(files).length > 1
        ? copy.confirmRestoreAllBackups
        : copy.confirmRestoreBackup;
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError(null);
    try {
      const restored = await engine.restoreBackups(analysis, files);
      const restoredSet = new Set(restored);
      const restoredBackups = new Set(Object.values(files));
      setResult((previous) => {
        if (!previous) return previous;
        const backupFiles = { ...previous.backupFiles };
        for (const file of restoredSet) delete backupFiles[file];
        return {
          ...previous,
          backupFiles,
          backups: previous.backups.filter(
            (backup) => !restoredBackups.has(backup),
          ),
          applied: previous.applied.filter((file) => !restoredSet.has(file)),
        };
      });
      setGitOutput(`${copy.backupsRestored}\n${restored.join("\n")}`.trim());
      await refreshGit();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.error);
    } finally {
      setBusy(false);
    }
  };

  const toggleFeature = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleOverwriteFile = (path: string) => {
    setOverwriteFiles((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleFile = (path: string) => {
    setExcludedFiles((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  return (
    <div data-testid="repository-fusion-page" className="flex h-full">
      <main className={settingsLikeMainScrollClassName}>
        <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5 pb-10">
          <header className="space-y-1">
            <div className="flex items-center gap-2">
              <GitFork className="size-5 text-primary" aria-hidden />
              <Typography.H2>{copy.title}</Typography.H2>
            </div>
            <p className="max-w-3xl text-sm text-muted">{copy.subtitle}</p>
          </header>

          {!canRun ? (
            <p
              className={cn(
                statusToneBannerClassName.warning,
                "rounded-xl px-4 py-3 text-sm",
              )}
            >
              {copy.cloudNeedsConversation}
            </p>
          ) : null}

          <section className="rounded-2xl border border-border bg-surface p-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  className="text-xs font-medium text-muted"
                  htmlFor="fusion-base-url"
                >
                  {copy.baseUrl}
                </label>
                <input
                  id="fusion-base-url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  className={inputClassName}
                  placeholder={copy.baseUrlPlaceholder}
                  dir="ltr"
                  disabled={busy}
                />
                <input
                  value={baseBranch}
                  onChange={(event) => setBaseBranch(event.target.value)}
                  className={inputClassName}
                  placeholder={`${copy.baseBranch} — ${copy.branchPlaceholder}`}
                  dir="ltr"
                  disabled={busy}
                  aria-label={copy.baseBranch}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  className="text-xs font-medium text-muted"
                  htmlFor="fusion-source-url"
                >
                  {copy.sourceUrl}
                </label>
                <input
                  id="fusion-source-url"
                  value={sourceUrl}
                  onChange={(event) => setSourceUrl(event.target.value)}
                  className={inputClassName}
                  placeholder={copy.sourceUrlPlaceholder}
                  dir="ltr"
                  disabled={busy}
                />
                <input
                  value={sourceBranch}
                  onChange={(event) => setSourceBranch(event.target.value)}
                  className={inputClassName}
                  placeholder={`${copy.sourceBranch} — ${copy.branchPlaceholder}`}
                  dir="ltr"
                  disabled={busy}
                  aria-label={copy.sourceBranch}
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <BrandButton
                testId="fusion-reset"
                type="button"
                variant="tertiary"
                isDisabled={busy || !analysis}
                onClick={handleReset}
              >
                {copy.reset}
              </BrandButton>
              <BrandButton
                testId="fusion-export"
                type="button"
                variant="tertiary"
                isDisabled={busy || !analysis}
                onClick={handleExportReport}
                startContent={<Download className="size-4" aria-hidden />}
              >
                {copy.exportReport}
              </BrandButton>
              <BrandButton
                testId="fusion-analyze"
                type="button"
                variant="primary"
                isDisabled={
                  busy || !canRun || !baseUrl.trim() || !sourceUrl.trim()
                }
                onClick={handleAnalyze}
                startContent={
                  busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Play className="size-4" aria-hidden />
                  )
                }
              >
                {busy ? copy.analyzing : copy.analyze}
              </BrandButton>
              <span className="text-2xs text-muted" dir="ltr">
                {copy.workspace}: {workingDir}
              </span>
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-2xs text-muted">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {copy.securityNote}
            </p>
          </section>

          {progress.length > 0 ? (
            <div className="space-y-2">
              <StageRail progress={progress} copy={copy} />
              <p className="text-xs text-muted" role="status">
                {stageLabel(
                  progress[progress.length - 1]?.stage ?? "idle",
                  copy,
                )}
              </p>
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              data-testid="fusion-error"
              className={cn(
                statusToneBannerClassName.danger,
                "flex items-start gap-2 rounded-xl px-4 py-3 text-sm",
              )}
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="whitespace-pre-wrap break-words">{error}</span>
            </p>
          ) : null}

          {analysis ? (
            <>
              <section className="space-y-3">
                <Typography.H3>{copy.repositoryComparison}</Typography.H3>
                <div className="grid gap-3 md:grid-cols-2">
                  <RepoCard
                    title={copy.base}
                    repo={analysis.base}
                    copy={copy}
                  />
                  <RepoCard
                    title={copy.source}
                    repo={analysis.source}
                    copy={copy}
                  />
                </div>
                <p className="font-mono text-2xs text-muted" dir="ltr">
                  {copy.basePath}: {analysis.baseDir}
                </p>
                {analysis.conflicts.files.length > 0 ||
                analysis.conflicts.symbols.length > 0 ||
                analysis.conflicts.dependencies.length > 0 ? (
                  <div
                    className={cn(
                      statusToneBannerClassName.warning,
                      "rounded-xl p-3 text-xs",
                    )}
                  >
                    <p className="font-medium">{copy.conflicts}</p>
                    <p className="mt-1">
                      {copy.conflictFiles}: {analysis.conflicts.files.length} ·{" "}
                      {copy.symbolConflicts}:{" "}
                      {analysis.conflicts.symbols.length}
                    </p>
                    {analysis.conflicts.dependencies.length > 0 ? (
                      <p className="mt-1">
                        {copy.dependencies}:{" "}
                        {analysis.conflicts.dependencies
                          .map(
                            (item) =>
                              `${item.name} (${item.base} → ${item.source})`,
                          )
                          .join(", ")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </section>

              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Typography.H3>
                    {copy.features} ({analysis.features.length})
                  </Typography.H3>
                  <div className="flex flex-wrap gap-2">
                    <BrandButton
                      type="button"
                      variant="tertiary"
                      onClick={() =>
                        setSelected(
                          new Set(
                            analysis.features.map((feature) => feature.id),
                          ),
                        )
                      }
                      isDisabled={busy}
                    >
                      {copy.selectAll}
                    </BrandButton>
                    <BrandButton
                      type="button"
                      variant="tertiary"
                      onClick={() => setSelected(new Set())}
                      isDisabled={busy}
                    >
                      {copy.clearSelection}
                    </BrandButton>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative min-w-64 flex-1">
                    <Search
                      className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                      aria-hidden
                    />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className={`${inputClassName} ps-9`}
                      placeholder={copy.searchFeatures}
                      aria-label={copy.searchFeatures}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted">
                    <input
                      type="checkbox"
                      checked={conflictsOnly}
                      onChange={(event) =>
                        setConflictsOnly(event.target.checked)
                      }
                      className="accent-primary"
                    />
                    {copy.conflictsOnly}
                  </label>
                </div>
                {analysis.features.length === 0 ? (
                  <p className="text-sm text-muted">{copy.noFeatures}</p>
                ) : visibleFeatures.length === 0 ? (
                  <p className="text-sm text-muted">
                    {copy.noMatchingFeatures}
                  </p>
                ) : (
                  <ul className="flex max-h-136 flex-col gap-2 overflow-y-auto pe-1">
                    {visibleFeatures.map((feature) => (
                      <FeatureRow
                        key={feature.id}
                        feature={feature}
                        checked={selected.has(feature.id)}
                        onToggle={() => toggleFeature(feature.id)}
                        excludedFiles={excludedFiles}
                        onToggleFile={toggleFile}
                        overwriteFiles={overwriteFiles}
                        onToggleOverwrite={toggleOverwriteFile}
                        overwriteExisting={overwriteExisting}
                        copy={copy}
                      />
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <BrandButton
                    testId="fusion-preview"
                    type="button"
                    variant="secondary"
                    isDisabled={busy || effectiveFeatures.length === 0}
                    onClick={handlePreview}
                    startContent={
                      <ArrowRightLeft className="size-4" aria-hidden />
                    }
                  >
                    {busy ? copy.previewing : copy.preview}
                  </BrandButton>
                  <BrandButton
                    testId="fusion-apply"
                    type="button"
                    variant="primary"
                    isDisabled={busy || effectiveFeatures.length === 0}
                    onClick={handleApply}
                    startContent={
                      busy ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <GitMerge className="size-4" aria-hidden />
                      )
                    }
                  >
                    {busy ? copy.applying : copy.apply}
                  </BrandButton>
                </div>
                <div className="mt-3 grid gap-2 text-xs text-muted md:grid-cols-2">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(event) =>
                        setOverwriteExisting(event.target.checked)
                      }
                      className="mt-0.5 accent-primary"
                    />
                    {copy.overwrite}
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={mergeDependencies}
                      onChange={(event) =>
                        setMergeDependencies(event.target.checked)
                      }
                      className="mt-0.5 accent-primary"
                    />
                    {copy.mergeDependencies}
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={overwriteDependencyVersions}
                      onChange={(event) =>
                        setOverwriteDependencyVersions(event.target.checked)
                      }
                      className="mt-0.5 accent-primary"
                    />
                    {copy.overwriteVersions}
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={verifyBuild}
                      onChange={(event) => setVerifyBuild(event.target.checked)}
                      className="mt-0.5 accent-primary"
                    />
                    {copy.verify}
                  </label>
                </div>
              </section>

              {preview ? (
                <section className="rounded-2xl border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Typography.H3>{copy.changesPreview}</Typography.H3>
                    <span className="text-2xs text-muted">
                      {copy.files}: {preview.files.length}
                    </span>
                  </div>
                  <pre
                    className="mt-3 max-h-112 overflow-auto rounded-xl bg-base-secondary p-3 font-mono text-2xs leading-5 text-contrast"
                    dir="ltr"
                  >
                    {preview.text}
                  </pre>
                </section>
              ) : null}

              {result ? (
                <section
                  data-testid="fusion-result"
                  className="space-y-3 rounded-2xl border border-feedback-success/30 bg-feedback-success/5 p-4"
                >
                  <Typography.H3>{copy.stageDone}</Typography.H3>
                  <div className="grid gap-2 text-xs text-muted md:grid-cols-2">
                    <p>
                      {copy.applied}:{" "}
                      <span className="text-contrast">
                        {result.applied.length}
                      </span>
                    </p>
                    <p>
                      {copy.skipped}:{" "}
                      <span className="text-contrast">
                        {result.skipped.length}
                      </span>
                    </p>
                    <p>
                      {copy.backups}:{" "}
                      <span className="text-contrast">
                        {result.backups.length}
                      </span>
                    </p>
                    <p>
                      {copy.dependenciesAdded}:{" "}
                      <span className="text-contrast">
                        {Object.keys(result.dependenciesAdded).length}
                      </span>
                    </p>
                  </div>
                  {result.dependencyConflicts.length > 0 ? (
                    <p className="text-xs text-feedback-warning">
                      {copy.conflicts}:{" "}
                      {result.dependencyConflicts
                        .map(
                          (item) =>
                            `${item.name} (${item.base} → ${item.source})`,
                        )
                        .join(", ")}
                    </p>
                  ) : null}
                  <div className="grid gap-2 text-xs md:grid-cols-2">
                    <p>
                      {copy.install}:{" "}
                      <span className="text-contrast">
                        {result.verification.install
                          ? `${result.verification.install.exitCode}`
                          : copy.notRun}
                      </span>
                    </p>
                    <p>
                      {copy.build}:{" "}
                      <span className="text-contrast">
                        {result.verification.build
                          ? `${result.verification.build.exitCode}`
                          : copy.notRun}
                      </span>
                    </p>
                  </div>
                  {result.verification.install?.output ||
                  result.verification.build?.output ? (
                    <pre
                      className="max-h-60 overflow-auto rounded-xl bg-base-secondary p-3 font-mono text-2xs"
                      dir="ltr"
                    >
                      {result.verification.install?.output}
                      {result.verification.build?.output
                        ? `\n${result.verification.build.output}`
                        : ""}
                    </pre>
                  ) : null}
                  <pre
                    className="max-h-48 overflow-auto rounded-xl bg-base-secondary p-3 font-mono text-2xs"
                    dir="ltr"
                  >
                    {result.diffStat}
                  </pre>
                  {Object.keys(result.backupFiles).length > 0 ? (
                    <div className="rounded-xl border border-border bg-base-secondary/40 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-contrast">
                          {copy.backups}
                        </p>
                        <BrandButton
                          type="button"
                          variant="tertiary"
                          isDisabled={busy}
                          onClick={() =>
                            void handleRestoreBackups(result.backupFiles)
                          }
                        >
                          {copy.restoreAllBackups}
                        </BrandButton>
                      </div>
                      <ul className="mt-2 space-y-2">
                        {Object.entries(result.backupFiles).map(
                          ([file, backup]) => (
                            <li
                              key={file}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <span className="break-all font-mono text-muted">
                                {file}
                              </span>
                              <BrandButton
                                type="button"
                                variant="tertiary"
                                isDisabled={busy}
                                onClick={() =>
                                  void handleRestoreBackups({
                                    [file]: backup,
                                  })
                                }
                              >
                                {copy.restoreBackup}
                              </BrandButton>
                            </li>
                          ),
                        )}
                      </ul>
                    </div>
                  ) : null}
                  <BrandButton
                    type="button"
                    variant="tertiary"
                    isDisabled={busy}
                    onClick={() => void handleDiscard()}
                  >
                    {copy.discardChanges}
                  </BrandButton>
                </section>
              ) : null}

              <section className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitBranch className="size-4 text-primary" aria-hidden />
                    <Typography.H3>{copy.gitTitle}</Typography.H3>
                  </div>
                  <BrandButton
                    type="button"
                    variant="tertiary"
                    isDisabled={busy}
                    onClick={() => void refreshGit()}
                    startContent={<RefreshCw className="size-4" aria-hidden />}
                  >
                    {copy.refreshGit}
                  </BrandButton>
                </div>
                {gitState ? (
                  <div className="mt-3 grid gap-2 text-xs text-muted md:grid-cols-2">
                    <p>
                      {copy.branch}:{" "}
                      <span className="font-mono text-contrast">
                        {gitState.branch}
                      </span>
                    </p>
                    <p className="truncate" title={gitState.lastCommit}>
                      {copy.commit}:{" "}
                      <span className="font-mono text-contrast">
                        {gitState.lastCommit}
                      </span>
                    </p>
                    <p className="col-span-full">
                      {copy.aheadBehind}:{" "}
                      <span className="font-mono text-contrast">
                        {gitState.aheadBehind || "—"}
                      </span>
                    </p>
                    {gitState.conflictFiles.length > 0 ? (
                      <div className="col-span-full rounded-lg border border-feedback-warning/40 bg-feedback-warning/10 p-2 text-feedback-warning">
                        <p className="font-medium">
                          {copy.conflictFiles}: {gitState.conflictFiles.length}
                        </p>
                        <ul className="mt-1 space-y-1 font-mono text-2xs">
                          {gitState.conflictFiles.map((file) => (
                            <li key={file} className="break-all">
                              {file}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    <pre
                      className="col-span-full max-h-32 overflow-auto rounded-lg bg-base-secondary p-2 font-mono text-2xs"
                      dir="ltr"
                    >
                      {gitState.status}
                    </pre>
                    {gitState.remotes ? (
                      <div className="col-span-full">
                        <p className="mb-1 font-medium text-contrast">
                          {copy.remotes}
                        </p>
                        <pre
                          className="max-h-24 overflow-auto rounded-lg bg-base-secondary p-2 font-mono text-2xs"
                          dir="ltr"
                        >
                          {gitState.remotes}
                        </pre>
                      </div>
                    ) : null}
                    {gitState.branches ? (
                      <div className="col-span-full">
                        <p className="mb-1 font-medium text-contrast">
                          {copy.branches}
                        </p>
                        <pre
                          className="max-h-28 overflow-auto rounded-lg bg-base-secondary p-2 font-mono text-2xs"
                          dir="ltr"
                        >
                          {gitState.branches}
                        </pre>
                      </div>
                    ) : null}
                    {gitState.history ? (
                      <div className="col-span-full">
                        <p className="mb-1 font-medium text-contrast">
                          {copy.history}
                        </p>
                        <pre
                          className="max-h-40 overflow-auto rounded-lg bg-base-secondary p-2 font-mono text-2xs"
                          dir="ltr"
                        >
                          {gitState.history}
                        </pre>
                      </div>
                    ) : null}
                    <div className="col-span-full">
                      <p className="mb-1 font-medium text-contrast">
                        {copy.diff}
                      </p>
                      <pre
                        className="max-h-60 overflow-auto rounded-lg bg-base-secondary p-2 font-mono text-2xs"
                        dir="ltr"
                      >
                        {gitState.diff || copy.noDiff}
                      </pre>
                    </div>
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <BrandButton
                    type="button"
                    variant="secondary"
                    isDisabled={busy}
                    onClick={() => void handleGit("fetch")}
                    startContent={<RefreshCw className="size-4" aria-hidden />}
                  >
                    {copy.fetch}
                  </BrandButton>
                  <BrandButton
                    type="button"
                    variant="secondary"
                    isDisabled={busy}
                    onClick={() => void handleGit("pull")}
                    startContent={
                      <GitCommitHorizontal className="size-4" aria-hidden />
                    }
                  >
                    {copy.pull}
                  </BrandButton>
                  <BrandButton
                    type="button"
                    variant="secondary"
                    isDisabled={busy}
                    onClick={() => void handleGit("push")}
                    startContent={<Upload className="size-4" aria-hidden />}
                  >
                    {copy.push}
                  </BrandButton>
                </div>
                <div className="mt-3 flex flex-col gap-2 md:flex-row">
                  <input
                    value={commitMessage}
                    onChange={(event) => setCommitMessage(event.target.value)}
                    className={inputClassName}
                    placeholder={copy.commitPlaceholder}
                    disabled={busy}
                  />
                  <BrandButton
                    type="button"
                    variant="primary"
                    isDisabled={busy || !commitMessage.trim()}
                    onClick={() => void handleGit("commit", commitMessage)}
                  >
                    {copy.commitChanges}
                  </BrandButton>
                </div>
                <div className="mt-3 flex flex-col gap-2 md:flex-row">
                  <input
                    value={branchName}
                    onChange={(event) => setBranchName(event.target.value)}
                    className={inputClassName}
                    placeholder={copy.branchName}
                    disabled={busy}
                    dir="ltr"
                    list="fusion-branch-suggestions"
                  />
                  <datalist id="fusion-branch-suggestions">
                    {branchSuggestions.map((branch) => (
                      <option key={branch} value={branch} />
                    ))}
                  </datalist>
                  <BrandButton
                    type="button"
                    variant="secondary"
                    isDisabled={busy || !branchName.trim()}
                    onClick={() => void handleGit("create-branch", branchName)}
                  >
                    {copy.createBranch}
                  </BrandButton>
                  <BrandButton
                    type="button"
                    variant="secondary"
                    isDisabled={busy || !branchName.trim()}
                    onClick={() => void handleGit("merge", branchName)}
                  >
                    {copy.mergeBranch}
                  </BrandButton>
                </div>
                {gitOutput ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium text-contrast">
                      {copy.gitOutput}
                    </p>
                    <pre
                      className="mt-1 max-h-48 overflow-auto rounded-xl bg-base-secondary p-3 font-mono text-2xs"
                      dir="ltr"
                    >
                      {gitOutput}
                    </pre>
                  </div>
                ) : null}
              </section>
            </>
          ) : (
            <p className="text-sm text-muted">{copy.noAnalysis}</p>
          )}
        </div>
      </main>
    </div>
  );
}
