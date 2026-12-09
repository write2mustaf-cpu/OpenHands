import React from "react";
import {
  AlertTriangle,
  FileText,
  GitBranch,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ManagedSkill } from "#/types/managed-skill";
import { I18nKey } from "#/i18n/declaration";
import { MarkdownRenderer } from "#/components/features/markdown/markdown-renderer";
import { BrandButton } from "#/components/features/settings/brand-button";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import {
  MODAL_MAX_WIDTH_VIEWPORT,
  ModalBody,
} from "#/components/shared/modals/modal-body";
import {
  installNativeSkill,
  isLocalManagedSkillsBackend,
} from "#/api/managed-skills-service";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import { displaySuccessToast } from "#/utils/custom-toast-handlers";
import {
  fetchGithubSkillCandidates,
  fetchSkillMarkdown,
  githubRawUrlFor,
  parseGithubSkillSource,
  type GithubSkillCandidate,
  type GithubSkillSource,
} from "#/utils/github-skill-source";
import {
  formControlMultilineFieldClassName,
  formControlSettingsFieldClassName,
} from "#/utils/form-control-classes";
import {
  parseSkillDocument,
  slugifySkillName,
  validateManagedSkillInput,
} from "#/utils/managed-skills";
import { cn } from "#/utils/utils";

type InstallTab = "github" | "file" | "text";

interface ManagedSkillInstallModalProps {
  onClose: () => void;
  onInstalled: (id: string) => void;
}

interface PreviewState {
  name: string;
  description: string;
  version: string;
  triggers: string[];
  instructions: string;
  sourceUrl: string | null;
  sourceLabel: string | null;
  nativeName: string | null;
  source: ManagedSkill["source"];
  kind: ManagedSkill["kind"];
}

export function ManagedSkillInstallModal({
  onClose,
  onInstalled,
}: ManagedSkillInstallModalProps) {
  const { t } = useTranslation("openhands");
  const addSkill = useManagedSkillsStore((state) => state.addSkill);
  const updateSkill = useManagedSkillsStore((state) => state.updateSkill);

  const [tab, setTab] = React.useState<InstallTab>("github");
  const [url, setUrl] = React.useState("");
  const [ref, setRef] = React.useState("");
  const [repoPath, setRepoPath] = React.useState("");
  const [text, setText] = React.useState("");
  const [fileName, setFileName] = React.useState("");
  const [candidates, setCandidates] = React.useState<GithubSkillCandidate[]>(
    [],
  );
  const [selectedCandidate, setSelectedCandidate] = React.useState("");
  const [parsedSource, setParsedSource] =
    React.useState<GithubSkillSource | null>(null);
  const [preview, setPreview] = React.useState<PreviewState | null>(null);
  const [trusted, setTrusted] = React.useState(false);
  const [force, setForce] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [phase, setPhase] = React.useState<"idle" | "fetching" | "installing">(
    "idle",
  );
  const [progress, setProgress] = React.useState(0);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const previewRequestRef = React.useRef(0);

  React.useEffect(
    () => () => {
      previewRequestRef.current += 1;
    },
    [],
  );

  const resetPreview = () => {
    previewRequestRef.current += 1;
    setPhase("idle");
    setPreview(null);
    setTrusted(false);
    setForce(false);
    setError(null);
    setProgress(0);
    setCandidates([]);
    setSelectedCandidate("");
    setParsedSource(null);
  };

  const buildPreview = (
    content: string,
    sourceUrl: string | null,
    sourceLabel: string | null,
    source: ManagedSkill["source"],
    kind: ManagedSkill["kind"],
    nativeName: string | null = null,
    fallbackName: string | null = null,
  ) => {
    setTrusted(false);
    setForce(false);
    const document = parseSkillDocument(
      content,
      (fallbackName || (source === "file" ? fileName : "") || "skill").replace(
        /\.[^.]+$/,
        "",
      ),
    );
    const validation = validateManagedSkillInput({
      name: document.name,
      description: document.description,
      version: document.version,
      triggers: document.triggers,
      instructions: document.instructions,
    });
    if (!validation.valid) {
      setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
      setPreview(null);
      setProgress(0);
      return;
    }
    setPreview({
      name: document.name,
      description: document.description,
      version: document.version,
      triggers: document.triggers,
      instructions: document.instructions,
      sourceUrl,
      sourceLabel,
      nativeName,
      source,
      kind,
    });
    setError(null);
    setProgress(50);
  };

  const fetchFromGithub = async (
    candidateUrl?: string,
    candidatePath?: string,
  ) => {
    const requestId = previewRequestRef.current + 1;
    previewRequestRef.current = requestId;
    setError(null);
    setCandidates([]);
    setPreview(null);
    setTrusted(false);
    setForce(false);
    const source = parseGithubSkillSource(candidateUrl ?? url);
    if (!source) {
      setParsedSource(null);
      setError(t(I18nKey.SETTINGS$MCP_ERROR_URL_INVALID));
      return;
    }
    setParsedSource(source);
    setPhase("fetching");
    setProgress(15);
    try {
      const targetUrl = candidateUrl ?? githubRawUrlFor(source, ref);
      const content = await fetchSkillMarkdown(targetUrl);
      if (requestId !== previewRequestRef.current) return;
      setProgress(35);
      buildPreview(
        content,
        targetUrl,
        candidatePath ?? source.path ?? `${source.owner}/${source.repo}`,
        "github",
        isLocalManagedSkillsBackend() ? "installed" : "local",
        source.repoPath ?? source.path ?? source.repo,
        source.repo,
      );
    } catch (fetchError) {
      if (requestId !== previewRequestRef.current) return;
      if (!candidateUrl) {
        const found = await fetchGithubSkillCandidates(
          source,
          ref.trim() || source.ref,
        ).catch(() => []);
        if (requestId !== previewRequestRef.current) return;
        if (found.length > 0) {
          setCandidates(found);
          setSelectedCandidate(found[0].path);
          setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_CHOOSE_CANDIDATE));
          setPhase("idle");
          return;
        }
      }
      const message =
        fetchError instanceof Error ? fetchError.message : "FETCH_FAILED";
      setError(
        message === "HTTP_404"
          ? t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_NOT_FOUND)
          : message === "FILE_TOO_LARGE"
            ? t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TOO_LARGE)
            : t(I18nKey.COMMON$FETCH_ERROR),
      );
    } finally {
      if (requestId === previewRequestRef.current) {
        setPhase("idle");
        setProgress(0);
      }
    }
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    const requestId = previewRequestRef.current + 1;
    previewRequestRef.current = requestId;
    setFileName(file.name);
    setPreview(null);
    setTrusted(false);
    setProgress(0);
    if (file.size > 200_000) {
      setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TOO_LARGE));
      return;
    }
    setError(null);
    try {
      const content = await file.text();
      if (requestId !== previewRequestRef.current) return;
      setText(content);
      buildPreview(content, null, file.name, "file", "local", null, file.name);
    } catch {
      if (requestId === previewRequestRef.current) {
        setError(t(I18nKey.COMMON$FETCH_ERROR));
      }
    }
  };

  const handleTextPreview = () => {
    previewRequestRef.current += 1;
    if (!text.trim()) {
      setPreview(null);
      setTrusted(false);
      setForce(false);
      setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
      return;
    }
    buildPreview(text, null, null, "text", "local", null, "skill");
  };

  const handleInstall = async () => {
    if (!preview || !trusted) return;
    const validation = validateManagedSkillInput(preview);
    if (!validation.valid) {
      setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
      return;
    }

    const slug = slugifySkillName(preview.name);
    const existing = useManagedSkillsStore
      .getState()
      .skills.find(
        (skill) =>
          slugifySkillName(skill.slug || skill.name) === slug ||
          (preview.nativeName && skill.nativeName === preview.nativeName),
      );
    if (existing && !force) {
      setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_ALREADY));
      return;
    }

    setPhase("installing");
    setProgress(65);
    setError(null);

    let nativeName = preview.nativeName;
    let installedAt: string | null = null;

    try {
      if (tab === "github" && parsedSource && isLocalManagedSkillsBackend()) {
        const result = await installNativeSkill({
          source: parsedSource.nativeSource,
          ref: ref.trim() || parsedSource.ref || null,
          repo_path: repoPath.trim() || parsedSource.repoPath || null,
          force,
        });
        nativeName = result.name;
        installedAt = result.installedAt;
        setProgress(85);
      }

      const input = {
        name: preview.name,
        description: preview.description,
        version: preview.version,
        triggers: preview.triggers,
        instructions: preview.instructions,
        kind: preview.kind,
        source: preview.source,
        sourceUrl: preview.sourceUrl,
        sourceLabel: preview.sourceLabel,
        nativeName,
        installedAt,
        enabled: true,
      };

      const id = existing
        ? updateSkill(existing.id, input)
          ? existing.id
          : null
        : addSkill(input);

      if (!id) {
        setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
        setPhase("idle");
        return;
      }

      setProgress(100);
      displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_SUCCESS));
      onInstalled(id);
    } catch (installError) {
      const message = installError instanceof Error ? installError.message : "";
      setError(
        /409|already/i.test(message)
          ? t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_ALREADY)
          : t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR),
      );
      setPhase("idle");
      setProgress(0);
    }
  };

  const tabs: Array<{ id: InstallTab; label: I18nKey; icon: React.ReactNode }> =
    [
      {
        id: "github",
        label: I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_GITHUB,
        icon: <GitBranch className="size-4" aria-hidden />,
      },
      {
        id: "file",
        label: I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_FILE,
        icon: <Upload className="size-4" aria-hidden />,
      },
      {
        id: "text",
        label: I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TEXT,
        icon: <FileText className="size-4" aria-hidden />,
      },
    ];

  return (
    <ModalBackdrop onClose={phase === "idle" ? onClose : undefined}>
      <ModalBody
        width="xl"
        testID="managed-skill-install-modal"
        className={cn(
          "extension-dialog-height items-stretch gap-4 overflow-hidden border border-border",
          MODAL_MAX_WIDTH_VIEWPORT,
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {t(I18nKey.SETTINGS$SKILLS_ADD_MODAL_TITLE)}
            </h2>
            <p className="mt-1 text-xs text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_ADD_MODAL_INTRO)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase !== "idle"}
            aria-label={t(I18nKey.BUTTON$CLOSE)}
            className="flex size-8 items-center justify-center rounded-lg text-tertiary-alt hover:bg-surface-raised hover:text-foreground disabled:opacity-30"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        <div className="flex gap-1 rounded-lg bg-base-secondary p-1">
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                setTab(entry.id);
                resetPreview();
              }}
              aria-pressed={tab === entry.id}
              disabled={phase !== "idle"}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50",
                tab === entry.id
                  ? "bg-surface-raised text-foreground shadow-sm"
                  : "text-tertiary-light hover:text-foreground",
              )}
            >
              {entry.icon}
              {t(entry.label)}
            </button>
          ))}
        </div>

        {progress > 0 ? (
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-1.5 overflow-hidden rounded-full bg-border"
          >
            <div
              className="progress-fill-width h-full rounded-full bg-primary transition-all duration-300"
              style={
                { "--progress-width": `${progress}%` } as React.CSSProperties
              }
            />
          </div>
        ) : null}

        <div className="custom-scrollbar-always flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pe-1">
          {tab === "github" ? (
            <>
              <SettingsInput
                testId="managed-skill-install-url"
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_URL)}
                type="text"
                value={url}
                onChange={(value) => {
                  setUrl(value);
                  resetPreview();
                }}
                placeholder={t(I18nKey.SETTINGS$PLUGINS_SOURCE_PLACEHOLDER)}
                inputDir="ltr"
                isDisabled={phase !== "idle"}
                hint={t(I18nKey.SETTINGS$SKILLS_ADD_MODAL_URL_FORMATS)}
              />
              <details className="rounded-lg border border-border bg-base-secondary p-2.5">
                <summary className="cursor-pointer text-xs text-tertiary-light">
                  {t(I18nKey.COMMON$ADVANCED_SETTINGS)}
                </summary>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <SettingsInput
                    label={t(I18nKey.SETTINGS$PLUGINS_REF_LABEL)}
                    type="text"
                    value={ref}
                    onChange={(value) => {
                      setRef(value);
                      resetPreview();
                    }}
                    inputDir="ltr"
                    isDisabled={phase !== "idle"}
                  />
                  <SettingsInput
                    label={t(I18nKey.SETTINGS$PLUGINS_REPO_PATH_LABEL)}
                    type="text"
                    value={repoPath}
                    onChange={(value) => {
                      setRepoPath(value);
                      resetPreview();
                    }}
                    inputDir="ltr"
                    isDisabled={phase !== "idle"}
                  />
                </div>
              </details>
              <div className="flex flex-wrap gap-2">
                <BrandButton
                  type="button"
                  variant="secondary"
                  testId="managed-skill-install-fetch"
                  isDisabled={!url.trim() || phase !== "idle"}
                  startContent={
                    phase === "fetching" ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <GitBranch className="size-4" aria-hidden />
                    )
                  }
                  onClick={() => fetchFromGithub()}
                >
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_FETCH)}
                </BrandButton>
                {candidates.length > 0 ? (
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <select
                      value={selectedCandidate}
                      disabled={phase !== "idle"}
                      onChange={(event) =>
                        setSelectedCandidate(event.target.value)
                      }
                      className={cn(
                        formControlSettingsFieldClassName,
                        "max-w-full flex-1",
                      )}
                    >
                      {candidates.map((candidate) => (
                        <option key={candidate.path} value={candidate.path}>
                          {candidate.path}
                        </option>
                      ))}
                    </select>
                    <BrandButton
                      type="button"
                      variant="tertiary"
                      isDisabled={phase !== "idle"}
                      onClick={() => {
                        const candidate = candidates.find(
                          (entry) => entry.path === selectedCandidate,
                        );
                        if (candidate) {
                          fetchFromGithub(candidate.rawUrl, candidate.path);
                        }
                      }}
                    >
                      {t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_USE_CANDIDATE)}
                    </BrandButton>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {tab === "file" ? (
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,.txt"
                disabled={phase !== "idle"}
                className="sr-only"
                onChange={(event) => {
                  const input = event.currentTarget;
                  const file = input.files?.[0] ?? null;
                  input.value = "";
                  void handleFile(file);
                }}
              />
              <button
                type="button"
                disabled={phase !== "idle"}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-input bg-base-secondary p-4 text-center hover:border-primary/50 disabled:pointer-events-none disabled:opacity-50"
              >
                <Upload className="size-6 text-tertiary-alt" aria-hidden />
                <span className="text-sm text-foreground">
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_CHOOSE_FILE)}
                </span>
                <span className="text-xs text-tertiary-alt">
                  {fileName ||
                    t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_FILE_HINT)}
                </span>
              </button>
            </div>
          ) : null}

          {tab === "text" ? (
            <div className="flex flex-col gap-2">
              <label className="text-sm">
                {t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TEXT)}
              </label>
              <textarea
                data-testid="managed-skill-install-text"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  resetPreview();
                }}
                rows={12}
                disabled={phase !== "idle"}
                placeholder={t(
                  I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TEXT_HINT,
                )}
                className={cn(
                  formControlMultilineFieldClassName,
                  "min-h-56 font-mono text-xs leading-5",
                )}
                dir="auto"
              />
              <BrandButton
                type="button"
                variant="secondary"
                onClick={handleTextPreview}
                isDisabled={!text.trim() || phase !== "idle"}
              >
                {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_PREVIEW)}
              </BrandButton>
            </div>
          ) : null}

          {error ? (
            <div
              data-testid="managed-skill-install-error"
              className="flex items-start gap-2 rounded-lg border border-feedback-error/30 bg-feedback-error/5 p-2.5 text-xs text-feedback-error"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : null}

          {preview ? (
            <section
              data-testid="managed-skill-install-preview"
              className="flex flex-col gap-2 rounded-xl border border-border bg-base-secondary p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {preview.name}
                </h3>
                <span className="text-2xs text-tertiary-alt">
                  {`v${preview.version}`}
                </span>
              </div>
              {preview.description ? (
                <p className="text-xs leading-5 text-tertiary-light">
                  {preview.description}
                </p>
              ) : null}
              {preview.triggers.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {preview.triggers.map((trigger) => (
                    <span
                      key={trigger}
                      className="rounded-full bg-surface-raised px-2 py-0.5 text-2xs text-tertiary-light"
                    >
                      {trigger}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="max-h-64 overflow-y-auto rounded-lg border border-border bg-base-secondary p-2 text-sm">
                <MarkdownRenderer includeStandard includeHeadings>
                  {preview.instructions}
                </MarkdownRenderer>
              </div>
            </section>
          ) : null}

          {preview ? (
            <div className="space-y-2 rounded-xl border border-markdown-alert-warning/30 bg-markdown-alert-warning/5 p-3">
              <div className="flex items-start gap-2 text-xs leading-5 text-markdown-alert-warning dark:text-markdown-alert-warning">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_SECURITY)}
                </span>
              </div>
              <label className="flex items-start gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={trusted}
                  disabled={phase !== "idle"}
                  onChange={(event) => setTrusted(event.target.checked)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>{t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TRUST)}</span>
              </label>
              {error === t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_ALREADY) ? (
                <label className="flex items-start gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={force}
                    disabled={phase !== "idle"}
                    onChange={(event) => setForce(event.target.checked)}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span>
                    {t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_FORCE)}
                  </span>
                </label>
              ) : null}
            </div>
          ) : null}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border pt-3">
          <BrandButton
            type="button"
            variant="secondary"
            onClick={onClose}
            isDisabled={phase !== "idle"}
          >
            {t(I18nKey.BUTTON$CANCEL)}
          </BrandButton>
          <BrandButton
            type="button"
            variant="primary"
            testId="managed-skill-install-submit"
            isDisabled={!preview || !trusted || phase !== "idle"}
            startContent={
              phase === "installing" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : undefined
            }
            onClick={handleInstall}
          >
            {t(
              phase === "installing"
                ? I18nKey.SETTINGS$PLUGINS_INSTALLING
                : I18nKey.SETTINGS$PLUGINS_INSTALL,
            )}
          </BrandButton>
        </footer>
      </ModalBody>
    </ModalBackdrop>
  );
}
