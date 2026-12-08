import { useState } from "react";
import { DiffEditor } from "@monaco-editor/react";
import { Check, ShieldAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { I18nKey } from "#/i18n/declaration";
import { useBreakpoint } from "#/hooks/use-breakpoint";
import { useColorTheme } from "#/hooks/use-color-theme";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { useSaveWorkspaceFile } from "#/hooks/mutation/use-workspace-file-mutations";
import {
  isBufferDirty,
  useWorkspaceEditorStore,
} from "#/stores/workspace-editor-store";
import { resolveColorThemeAppearance } from "#/themes/color-themes";
import { getLanguageFromPath } from "#/utils/get-language-from-path";
import { workspaceBasename } from "#/utils/workspace-absolute-path";

function PendingFileDiff({
  path,
  before,
  onAccept,
  onReject,
  acceptDisabled,
  rejectDisabled,
}: {
  path: string;
  before: string;
  onAccept: () => void;
  onReject: () => void;
  acceptDisabled: boolean;
  rejectDisabled: boolean;
}) {
  const { t } = useTranslation("openhands");
  const isMobile = useBreakpoint();
  const colorTheme = useColorTheme();
  const isLight = resolveColorThemeAppearance(colorTheme) === "light";
  const query = useWorkspaceFileContent(path);
  const current = query.data?.kind === "text" ? query.data.text : null;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-content">
          {workspaceBasename(path)}
        </span>
        <button
          type="button"
          onClick={onAccept}
          disabled={acceptDisabled}
          className="inline-flex h-7 items-center gap-1 rounded-lg bg-status-success px-2.5 text-xs font-medium text-white hover:bg-status-success disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Check className="size-3" aria-hidden />
          {t(I18nKey.WORKSPACE$AI_ACCEPT)}
        </button>
        <button
          type="button"
          onClick={onReject}
          disabled={rejectDisabled}
          title={
            rejectDisabled ? t(I18nKey.WORKSPACE$AI_MANUAL_EDITS) : undefined
          }
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-medium text-muted hover:bg-interactive-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-45"
        >
          <X className="size-3" aria-hidden />
          {t(I18nKey.WORKSPACE$AI_REJECT)}
        </button>
      </header>
      {current === null ? (
        <div className="flex h-40 items-center justify-center text-xs text-muted">
          {query.isLoading
            ? t(I18nKey.WORKSPACE$LOADING)
            : t(I18nKey.WORKSPACE$ERROR)}
        </div>
      ) : current === before ? (
        <div className="flex h-24 items-center justify-center px-6 text-center text-xs text-muted">
          {t(I18nKey.WORKSPACE$AI_WAITING)}
        </div>
      ) : (
        <div dir="ltr" className="h-[min(52vh,420px)] min-h-56">
          <DiffEditor
            original={before}
            modified={current}
            language={getLanguageFromPath(path)}
            theme={isLight ? "vs" : "vs-dark"}
            options={{
              readOnly: true,
              renderSideBySide: !isMobile,
              minimap: { enabled: false },
              automaticLayout: true,
              scrollBeyondLastLine: false,
              fontSize: isMobile ? 11.5 : 12.5,
              lineHeight: 18,
              padding: { top: 8, bottom: 8 },
              scrollbar: {
                verticalScrollbarSize: 8,
                horizontalScrollbarSize: 8,
                alwaysConsumeMouseWheel: false,
              },
            }}
          />
        </div>
      )}
    </section>
  );
}

export function WorkspacePendingReviewDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t } = useTranslation("openhands");
  const pendingEdits = useWorkspaceEditorStore((state) => state.pendingEdits);
  const buffers = useWorkspaceEditorStore((state) => state.buffers);
  const clearPendingEdit = useWorkspaceEditorStore(
    (state) => state.clearPendingEdit,
  );
  const clearAllPendingEdits = useWorkspaceEditorStore(
    (state) => state.clearAllPendingEdits,
  );
  const saveMutation = useSaveWorkspaceFile();
  const [busy, setBusy] = useState(false);
  const entries = Object.entries(pendingEdits);
  const dirtyPaths = entries
    .map(([path]) => path)
    .filter((path) => isBufferDirty(buffers[path]));

  const rejectOne = async (path: string, before: string) => {
    if (isBufferDirty(buffers[path])) return;
    setBusy(true);
    try {
      await saveMutation.mutateAsync({ path, content: before });
      clearPendingEdit(path);
    } catch {
      // The mutation surfaces its own toast; keep the pending edit for retry.
    } finally {
      setBusy(false);
    }
  };

  const rejectAll = async () => {
    if (dirtyPaths.length > 0) return;
    setBusy(true);
    try {
      for (const [path, pending] of entries) {
        await saveMutation.mutateAsync({ path, content: pending.before });
        clearPendingEdit(path);
      }
    } catch {
      // Stop at the first failure; keep the remaining pending edits for retry.
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={busy ? undefined : onClose}
      closeOnEscape={!busy}
      closeOnBackdropClick={!busy}
      aria-label={t(I18nKey.WORKSPACE$AI_REVIEW)}
    >
      <div className="flex max-h-[88dvh] w-[min(96vw,900px)] flex-col overflow-hidden rounded-2xl border border-border bg-canvas-base shadow-2xl">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-content">
              {t(I18nKey.WORKSPACE$AI_REVIEW)}
            </h2>
            <p className="text-xs text-muted">
              {t(I18nKey.WORKSPACE$AI_PENDING, { count: entries.length })}
            </p>
          </div>
          {entries.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() => clearAllPendingEdits()}
                disabled={busy}
                className="h-8 rounded-lg bg-status-success px-3 text-xs font-medium text-white hover:bg-status-success disabled:opacity-45"
              >
                {t(I18nKey.WORKSPACE$AI_ACCEPT_ALL)}
              </button>
              <button
                type="button"
                onClick={() => void rejectAll()}
                disabled={busy || dirtyPaths.length > 0}
                className="h-8 rounded-lg border border-border px-3 text-xs font-medium text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-45"
              >
                {t(I18nKey.WORKSPACE$AI_REJECT_ALL)}
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t(I18nKey.BUTTON$CANCEL)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-45"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        {dirtyPaths.length > 0 ? (
          <div className="flex items-start gap-2 border-b border-accent/30 bg-accent/10 px-4 py-2 text-xs text-accent dark:text-accent">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t(I18nKey.WORKSPACE$AI_MANUAL_EDITS)}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 custom-scrollbar-always">
          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">
              {t(I18nKey.WORKSPACE$AI_WAITING)}
            </p>
          ) : (
            entries.map(([path, pending]) => (
              <PendingFileDiff
                key={path}
                path={path}
                before={pending.before}
                acceptDisabled={busy}
                rejectDisabled={busy || dirtyPaths.includes(path)}
                onAccept={() => clearPendingEdit(path)}
                onReject={() => void rejectOne(path, pending.before)}
              />
            ))
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
