import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { I18nKey } from "#/i18n/declaration";
import {
  PythonProjectService,
  PythonServiceError,
  formatBytes,
} from "#/api/python-service/python-project-service.api";
import {
  getPythonServiceToken,
  getStoredPythonServiceUrl,
} from "#/api/python-service/python-service-config";

function errorMessage(error: unknown): string {
  if (error instanceof PythonServiceError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border-subtle bg-surface-raised p-3">
      <dt className="text-xs text-tertiary-light">{label}</dt>
      <dd className="mt-1 break-words text-sm text-contrast">{value}</dd>
    </div>
  );
}

interface ProjectPanelIntelligenceProps {
  workingDir: string | undefined;
  isActive: boolean;
}

/**
 * Read-only project analysis for the conversation's workspace. The service
 * runs locally, so no project content is sent to an LLM just to inspect it.
 */
export function ProjectPanelIntelligence({
  workingDir,
  isActive,
}: ProjectPanelIntelligenceProps) {
  const { t } = useTranslation("openhands");
  const serviceUrl = getStoredPythonServiceUrl();
  const token = getPythonServiceToken();
  // Keep the credential itself out of the React Query cache key.
  const authKey = token ? "authenticated" : "anonymous";
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- token is a credential, not cache-key data
  const analysis = useQuery({
    queryKey: ["python-project-analysis", serviceUrl, workingDir, authKey],
    queryFn: () =>
      PythonProjectService.analyze(serviceUrl, workingDir ?? "", { token }),
    enabled: isActive && !!workingDir,
    retry: false,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    meta: { disableToast: true },
  });

  const data = analysis.data;

  return (
    <div className="flex flex-col gap-3" data-testid="project-intelligence">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-contrast">
          {t(I18nKey.PROJECTS$INTELLIGENCE)}
        </h3>
        <button
          type="button"
          className="rounded-md border border-border-subtle px-2.5 py-1 text-xs text-muted transition-colors hover:text-foreground disabled:opacity-50"
          disabled={!workingDir || analysis.isFetching}
          onClick={() => void analysis.refetch()}
        >
          {t(I18nKey.BUTTON$REFRESH)}
        </button>
      </div>

      {!workingDir ? (
        <p
          className="text-sm text-muted"
          data-testid="project-intelligence-empty"
        >
          {t(I18nKey.PROJECTS$INTELLIGENCE_EMPTY)}
        </p>
      ) : analysis.isLoading ? (
        <p className="text-sm text-muted">{t(I18nKey.PROJECTS$LOADING)}</p>
      ) : analysis.isError ? (
        <div className="flex flex-col gap-1" role="alert">
          <p className="text-sm text-danger">
            {t(I18nKey.PROJECTS$INTELLIGENCE_FAILED)}
          </p>
          <p className="break-words text-xs text-muted">
            {errorMessage(analysis.error)}
          </p>
        </div>
      ) : data ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Metric
              label={t(I18nKey.COMMON$FILES)}
              value={data.file_count.toLocaleString()}
            />
            <Metric
              label={t(I18nKey.SETTINGS$PYTHON_SIZE)}
              value={formatBytes(data.total_bytes)}
            />
            <Metric
              label={t(I18nKey.SETTINGS$PYTHON_LANGUAGES)}
              value={
                data.languages?.length
                  ? data.languages
                      .slice(0, 5)
                      .map((item) => `${item.name} (${item.files})`)
                      .join(", ")
                  : "—"
              }
            />
            <Metric
              label={t(I18nKey.SETTINGS$PYTHON_SYMBOLS)}
              value={(data.symbols?.total ?? 0).toLocaleString()}
            />
            <Metric
              label={t(I18nKey.CONVERSATION$OVERVIEW_GIT)}
              value={
                data.git?.is_repo
                  ? `${data.git.branch ?? "—"} · ${data.git.files.length} ${t(I18nKey.SETTINGS$PYTHON_DIRTY)}`
                  : "—"
              }
            />
          </dl>
          {data.stack?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {data.stack.map((item) => (
                <span
                  key={item}
                  className="rounded-full border border-border-subtle px-2.5 py-1 text-xs text-tertiary-light"
                >
                  {item}
                </span>
              ))}
            </div>
          )}
        </>
      ) : null}

      <p className="text-xs text-muted">
        {t(I18nKey.PROJECTS$INTELLIGENCE_CONFIG)}{" "}
        <Link to="/settings/native" className="underline hover:text-foreground">
          {t(I18nKey.SETTINGS$NAV_NATIVE)}
        </Link>
      </p>
    </div>
  );
}
