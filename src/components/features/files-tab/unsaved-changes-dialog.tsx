import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { I18nKey } from "#/i18n/declaration";

interface UnsavedChangesDialogProps {
  path: string;
  onCancel: () => void;
  onDiscard: () => void;
  onSave: () => Promise<void>;
}

export function UnsavedChangesDialog({
  path,
  onCancel,
  onDiscard,
  onSave,
}: UnsavedChangesDialogProps) {
  const { t } = useTranslation("openhands");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave();
    } catch {
      // The save mutation surfaces its own error; keep the dialog open.
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={saving ? undefined : onCancel}
      closeOnEscape={!saving}
      closeOnBackdropClick={!saving}
      aria-label={t(I18nKey.WORKSPACE$UNSAVED)}
    >
      <div className="w-[min(92vw,400px)] rounded-2xl border border-border bg-canvas-base p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <AlertTriangle className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-content">
              {t(I18nKey.WORKSPACE$UNSAVED)}
            </h2>
            <p
              className="mt-2 break-all font-mono text-xs leading-5 text-muted"
              dir="auto"
              title={path}
            >
              {path}
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="h-9 rounded-xl px-3.5 text-sm text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-50"
          >
            {t(I18nKey.BUTTON$CANCEL)}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            disabled={saving}
            className="h-9 rounded-xl border border-status-error/40 px-3.5 text-sm font-medium text-status-error hover:bg-status-error/10 disabled:opacity-50 dark:text-status-error"
          >
            {t(I18nKey.WORKSPACE$DISCARD)}
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="h-9 rounded-xl bg-contrast px-3.5 text-sm font-medium text-contrast-foreground hover:opacity-90 disabled:opacity-50"
          >
            {t(I18nKey.WORKSPACE$SAVE_AND_CLOSE)}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
