import { useEffect, useState } from "react";
import {
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Monitor,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePreviewSession } from "#/hooks/use-preview-session";
import { I18nKey } from "#/i18n/declaration";
import type { PreviewMode } from "#/types/preview";
import { cn } from "#/utils/utils";
import { PreviewViewport } from "./preview-viewport";

function statusDotClass(status: string | undefined) {
  if (status === "ready") return "bg-feedback-success";
  if (status === "error") return "bg-feedback-error";
  if (status === "starting") return "bg-feedback-warning";
  return "bg-muted";
}

export function PreviewPanel({
  conversationId,
  projectDir,
}: {
  conversationId: string | null;
  projectDir: string | null;
}) {
  const { t } = useTranslation("openhands");
  const [requestedMode, setRequestedMode] = useState<PreviewMode | null>(null);
  const { isOpen, session, frame, sendInput, reload, restart, transportError } =
    usePreviewSession({
      conversationId,
      projectDir,
      mode: requestedMode,
    });

  useEffect(() => {
    setRequestedMode(null);
  }, [conversationId]);

  if (!isOpen || !conversationId || !projectDir) return null;

  const status = session?.status;
  const isReady = status === "ready";
  const isStarting = status === "starting" || status === "idle";
  const error = transportError ?? session?.error?.message ?? null;
  const activeMode = session?.mode ?? requestedMode;
  const modeLabel =
    activeMode === "android"
      ? t(I18nKey.PREVIEW$MODE_ANDROID)
      : t(I18nKey.PREVIEW$MODE_WEB);
  const nextMode = activeMode === "android" ? "web" : "android";
  const nextModeLabel =
    nextMode === "android"
      ? t(I18nKey.PREVIEW$MODE_ANDROID)
      : t(I18nKey.PREVIEW$MODE_WEB);
  const statusLabel =
    status === "ready"
      ? t(I18nKey.PREVIEW$STATUS_READY)
      : status === "starting" || status === "idle"
        ? t(I18nKey.PREVIEW$STATUS_STARTING)
        : status === "error"
          ? t(I18nKey.PREVIEW$STATUS_ERROR)
          : t(I18nKey.PREVIEW$STATUS_STOPPED);
  const logs = (session?.logs?.slice(-8) ?? []).filter(
    (line) => line !== error,
  );

  return (
    <section
      data-testid="preview-panel"
      className="flex h-72 shrink-0 flex-col border-b border-border/60 bg-surface sm:h-80 lg:h-96"
    >
      <div className="flex h-9 min-h-9 items-center gap-2 border-b border-border/60 px-3">
        <span
          className={cn("size-2 shrink-0 rounded-full", statusDotClass(status))}
          aria-hidden
        />
        <span className="shrink-0 text-xs font-medium text-foreground">
          {modeLabel}
        </span>
        <button
          type="button"
          data-testid="preview-mode-toggle"
          aria-label={nextModeLabel}
          title={nextModeLabel}
          onClick={() => setRequestedMode(nextMode)}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-contrast/10 hover:text-foreground"
        >
          {nextMode === "android" ? (
            <Smartphone className="size-3.5" aria-hidden />
          ) : (
            <Monitor className="size-3.5" aria-hidden />
          )}
        </button>
        <span
          aria-live="polite"
          className="truncate text-xs text-muted"
          data-testid="preview-status"
        >
          {statusLabel}
        </span>
        {isStarting ? (
          <Loader2 className="size-3 shrink-0 animate-spin text-muted" />
        ) : null}
        <div className="ms-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            data-testid="preview-reload"
            aria-label={t(I18nKey.PREVIEW$RELOAD)}
            title={t(I18nKey.PREVIEW$RELOAD)}
            disabled={!isReady}
            onClick={() => void reload()}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-contrast/10 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            data-testid="preview-restart"
            aria-label={t(I18nKey.PREVIEW$RESTART)}
            title={t(I18nKey.PREVIEW$RESTART)}
            disabled={isStarting}
            onClick={() => void restart()}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-contrast/10 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="size-4" aria-hidden />
          </button>
          {session?.url && session.mode !== "android" ? (
            <a
              href={session.url}
              target="_blank"
              rel="noreferrer"
              data-testid="preview-open-external"
              aria-label={t(I18nKey.PREVIEW$OPEN_EXTERNAL)}
              title={t(I18nKey.PREVIEW$OPEN_EXTERNAL)}
              className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-contrast/10 hover:text-foreground"
            >
              <ExternalLink className="size-4" aria-hidden />
            </a>
          ) : null}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="pointer-events-none absolute end-2 top-2 z-10 inline-flex items-center gap-1 rounded-md bg-contrast/70 px-1.5 py-0.5 text-3xs text-contrast-foreground">
          {session?.mode === "android" ? (
            <Smartphone className="size-3" aria-hidden />
          ) : (
            <Monitor className="size-3" aria-hidden />
          )}
          {modeLabel}
        </div>
        <PreviewViewport
          frame={frame}
          disabled={!isReady}
          onInput={sendInput}
        />
        {!frame && isStarting ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-contrast/40">
            <Loader2 className="size-5 animate-spin text-contrast-foreground" />
          </div>
        ) : null}
        {error ? (
          <div
            data-testid="preview-error"
            className="absolute inset-x-0 bottom-0 z-20 max-h-40 overflow-auto border-t border-feedback-error/30 bg-surface/95 p-3"
          >
            <p className="text-xs font-medium text-feedback-error">{error}</p>
            {logs.length > 0 ? (
              <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words text-3xs leading-4 text-muted">
                {logs.join("\n")}
              </pre>
            ) : null}
            <button
              type="button"
              onClick={() => void restart()}
              className="mt-2 rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-contrast/10"
            >
              {t(I18nKey.PREVIEW$RETRY)}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
