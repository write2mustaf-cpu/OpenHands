import React from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { formControlFieldClassName } from "#/utils/form-control-classes";
import { useToolRepositoryValidation } from "#/hooks/use-tool-repository-validation";
import {
  createToolRepositorySpec,
  MAX_TOOL_REPOSITORIES,
  toolRepositoryLocalPath,
} from "#/utils/tool-repositories";
import type {
  ToolRepositoryErrorCode,
  ToolRepositorySpec,
} from "#/types/tool-repositories";

interface ToolRepositoriesSectionProps {
  repositories: ToolRepositorySpec[];
  onChange: (repositories: ToolRepositorySpec[]) => void;
  projectRepository?: string | null;
  disabled?: boolean;
  className?: string;
  testId?: string;
}

function errorKey(error: ToolRepositoryErrorCode | undefined): I18nKey | null {
  switch (error) {
    case "invalid_url":
      return I18nKey.TOOL_REPOSITORIES$ERROR_INVALID_URL;
    case "unsupported_host":
      return I18nKey.TOOL_REPOSITORIES$ERROR_UNSUPPORTED_HOST;
    case "not_found":
      return I18nKey.TOOL_REPOSITORIES$ERROR_NOT_FOUND;
    case "private":
      return I18nKey.TOOL_REPOSITORIES$ERROR_PRIVATE;
    case "no_access":
      return I18nKey.TOOL_REPOSITORIES$ERROR_NO_ACCESS;
    case "branch_not_found":
      return I18nKey.TOOL_REPOSITORIES$ERROR_BRANCH;
    case "duplicate":
      return I18nKey.TOOL_REPOSITORIES$ERROR_DUPLICATE;
    case "network":
      return I18nKey.TOOL_REPOSITORIES$ERROR_NETWORK;
    case "clone_failed":
      return I18nKey.TOOL_REPOSITORIES$ERROR_CLONE;
    case "index_failed":
      return I18nKey.TOOL_REPOSITORIES$ERROR_INDEX;
    default:
      return null;
  }
}

function StatusBadge({ repository }: { repository: ToolRepositorySpec }) {
  const { t } = useTranslation("openhands");
  if (repository.validation === "checking") {
    return (
      <span className="inline-flex items-center gap-1 text-2xs text-muted">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        {t(I18nKey.TOOL_REPOSITORIES$CHECKING)}
      </span>
    );
  }
  if (repository.validation === "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-2xs text-feedback-success">
        <CheckCircle2 className="size-3" aria-hidden />
        {t(I18nKey.TOOL_REPOSITORIES$READY)}
      </span>
    );
  }
  if (repository.validation === "error") {
    return (
      <span className="inline-flex items-center gap-1 text-2xs text-feedback-error">
        <AlertCircle className="size-3" aria-hidden />
        {t(
          errorKey(repository.validationError) ??
            I18nKey.TOOL_REPOSITORIES$ERROR_NETWORK,
        )}
      </span>
    );
  }
  return null;
}

export function ToolRepositoriesSection({
  repositories,
  onChange,
  projectRepository,
  disabled = false,
  className,
  testId = "tool-repositories-section",
}: ToolRepositoriesSectionProps) {
  const { t } = useTranslation("openhands");

  const update = React.useCallback(
    (id: string, patch: Partial<ToolRepositorySpec>) => {
      onChange(
        repositories.map((repository) =>
          repository.id === id ? { ...repository, ...patch } : repository,
        ),
      );
    },
    [onChange, repositories],
  );

  const validate = React.useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          ToolRepositorySpec,
          | "validation"
          | "validationError"
          | "validationDetail"
          | "ref"
          | "refType"
          | "localPath"
        >
      >,
    ) => update(id, patch),
    [update],
  );

  useToolRepositoryValidation(repositories, !disabled, validate);

  const handleAdd = () => {
    if (repositories.length >= MAX_TOOL_REPOSITORIES) return;
    onChange([...repositories, createToolRepositorySpec("", "", repositories)]);
  };

  const handleUrlBlur = (repository: ToolRepositorySpec) => {
    const parsed = createToolRepositorySpec(
      repository.url,
      repository.ref,
      repositories.filter((entry) => entry.id !== repository.id),
      repository.id,
    );
    const projectName = projectRepository?.toLowerCase();
    const parsedName = parsed.fullName?.toLowerCase();
    if (projectName && parsedName && projectName === parsedName) {
      update(repository.id, {
        ...parsed,
        validation: "error",
        validationError: "duplicate",
      });
      return;
    }
    update(repository.id, parsed);
  };

  const handleRefChange = (repository: ToolRepositorySpec, ref: string) => {
    const duplicate =
      !!projectRepository &&
      projectRepository.toLowerCase() === repository.fullName.toLowerCase();
    update(repository.id, {
      ref,
      refType: /^[0-9a-f]{7,64}$/i.test(ref.trim()) ? "commit" : "branch",
      localPath: toolRepositoryLocalPath(repository.fullName, ref.trim()),
      validation: duplicate
        ? "error"
        : repository.fullName
          ? "idle"
          : repository.validation,
      validationError: duplicate
        ? "duplicate"
        : repository.fullName
          ? undefined
          : repository.validationError,
      setupStatus: "idle",
      setupError: undefined,
      large: undefined,
      index: undefined,
    });
  };

  return (
    <section
      className={cn("flex w-full flex-col gap-2.5", className)}
      data-testid={testId}
      aria-labelledby="tool-repositories-title"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            id="tool-repositories-title"
            className="text-sm font-medium leading-5 text-contrast"
          >
            {t(I18nKey.TOOL_REPOSITORIES$TOOLS_TITLE)}
          </h3>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            {t(I18nKey.TOOL_REPOSITORIES$TOOLS_DESCRIPTION)}
          </p>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          disabled={disabled || repositories.length >= MAX_TOOL_REPOSITORIES}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-contrast transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
          data-testid="add-tool-repository-button"
        >
          <Plus className="size-3.5" aria-hidden />
          {t(I18nKey.TOOL_REPOSITORIES$ADD)}
        </button>
      </div>

      {repositories.length >= MAX_TOOL_REPOSITORIES && (
        <p className="text-2xs leading-4 text-muted" role="status">
          {t(I18nKey.TOOL_REPOSITORIES$MAX_REACHED)}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {repositories.map((repository, index) => {
          const message = errorKey(repository.validationError);
          return (
            <div
              key={repository.id}
              className="flex flex-col gap-2 rounded-2xl border border-border bg-base-secondary/60 p-2.5"
              data-testid={`tool-repository-row-${index}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="text-2xs font-medium text-muted">
                    {t(I18nKey.TOOL_REPOSITORIES$READ_ONLY)}
                  </span>
                  <StatusBadge repository={repository} />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange(
                      repositories.filter(
                        (entry) => entry.id !== repository.id,
                      ),
                    )
                  }
                  disabled={disabled}
                  aria-label={t(I18nKey.TOOL_REPOSITORIES$REMOVE)}
                  title={t(I18nKey.TOOL_REPOSITORIES$REMOVE)}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-feedback-error disabled:opacity-50"
                  data-testid={`remove-tool-repository-${index}`}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-2xs text-muted">
                  {t(I18nKey.TOOL_REPOSITORIES$URL_LABEL)}
                </span>
                <input
                  value={repository.url}
                  onChange={(event) =>
                    update(repository.id, {
                      url: event.target.value,
                      fullName: "",
                      provider: null,
                      ref: "",
                      refType: "branch",
                      localPath: toolRepositoryLocalPath("", ""),
                      validation: "idle",
                      validationError: undefined,
                      setupStatus: "idle",
                      setupError: undefined,
                      large: undefined,
                      index: undefined,
                    })
                  }
                  onBlur={() => handleUrlBlur(repository)}
                  placeholder={t(I18nKey.TOOL_REPOSITORIES$URL_PLACEHOLDER)}
                  disabled={disabled}
                  dir="ltr"
                  spellCheck={false}
                  className={cn(
                    formControlFieldClassName,
                    "text-xs shadow-none",
                  )}
                  data-testid={`tool-repository-url-${index}`}
                />
              </label>

              <div className="flex items-center gap-2">
                <GitBranch
                  className="size-3.5 shrink-0 text-muted"
                  aria-hidden
                />
                <input
                  value={repository.ref}
                  onChange={(event) =>
                    handleRefChange(repository, event.target.value)
                  }
                  placeholder={t(I18nKey.TOOL_REPOSITORIES$REF_PLACEHOLDER)}
                  disabled={disabled}
                  dir="ltr"
                  spellCheck={false}
                  aria-label={t(I18nKey.TOOL_REPOSITORIES$REF_LABEL)}
                  className={cn(
                    formControlFieldClassName,
                    "text-xs shadow-none",
                  )}
                  data-testid={`tool-repository-ref-${index}`}
                />
              </div>

              {repository.validation === "error" && message && (
                <p
                  className="text-2xs leading-4 text-feedback-error"
                  role="alert"
                >
                  {t(message)}
                </p>
              )}
              {repository.large && (
                <p className="text-2xs leading-4 text-feedback-warning">
                  {t(I18nKey.TOOL_REPOSITORIES$LARGE_WARNING)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
