import { useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";

export type WorkspaceFileOperation =
  "create-file" | "create-folder" | "rename" | "copy" | "move" | "delete";

interface WorkspaceFileOperationDialogProps {
  operation: WorkspaceFileOperation;
  path: string;
  initialValue?: string;
  existingPaths?: string[];
  onClose: () => void;
  onConfirm: (value: string) => Promise<void>;
}

const TITLE_KEYS: Record<WorkspaceFileOperation, I18nKey> = {
  "create-file": I18nKey.WORKSPACE$NEW_FILE,
  "create-folder": I18nKey.WORKSPACE$NEW_FOLDER,
  rename: I18nKey.WORKSPACE$RENAME,
  copy: I18nKey.WORKSPACE$COPY,
  move: I18nKey.WORKSPACE$MOVE,
  delete: I18nKey.WORKSPACE$DELETE,
};

export function WorkspaceFileOperationDialog({
  operation,
  path,
  initialValue = "",
  existingPaths = [],
  onClose,
  onConfirm,
}: WorkspaceFileOperationDialogProps) {
  const { t } = useTranslation("openhands");
  const [value, setValue] = useState(initialValue);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const isDelete = operation === "delete";
  const actionKey: I18nKey =
    operation === "rename"
      ? I18nKey.WORKSPACE$RENAME
      : operation === "copy"
        ? I18nKey.WORKSPACE$COPY
        : operation === "move"
          ? I18nKey.WORKSPACE$MOVE
          : I18nKey.WORKSPACE$CREATE;

  const submit = async () => {
    if (pendingRef.current) return;
    if (!isDelete && !value.trim()) return;
    const next = value.trim();
    if (
      !isDelete &&
      next !== path &&
      existingPaths.some((existing) => existing === next)
    ) {
      setError(t(I18nKey.WORKSPACE$ALREADY_EXISTS));
      return;
    }
    setError(null);
    pendingRef.current = true;
    setPending(true);
    try {
      await onConfirm(isDelete ? path : value.trim());
      onClose();
    } catch {
      // The caller surfaces the transport error; keep the dialog open.
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={pending ? undefined : onClose}
      closeOnEscape={!pending}
      closeOnBackdropClick={!pending}
      aria-label={t(TITLE_KEYS[operation])}
    >
      <div className="w-[min(92vw,420px)] rounded-2xl border border-border bg-canvas-base p-5 shadow-2xl">
        <h2 className="text-base font-semibold text-content">
          {t(TITLE_KEYS[operation])}
        </h2>
        {isDelete ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-danger-soft p-3 text-sm text-danger-soft-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>{t(I18nKey.WORKSPACE$DELETE_CONFIRM, { path })}</p>
          </div>
        ) : (
          <label className="mt-4 flex flex-col gap-1.5 text-xs text-muted">
            {t(I18nKey.WORKSPACE$PATH)}
            <input
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void submit();
                }
              }}
              dir="ltr"
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm text-content outline-none focus:border-accent"
              placeholder={path}
            />
          </label>
        )}
        {error ? (
          <p
            role="alert"
            className="mt-2 text-xs text-status-error dark:text-status-error"
          >
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="h-9 rounded-xl px-3.5 text-sm text-muted hover:bg-interactive-hover hover:text-content disabled:opacity-50"
          >
            {t(I18nKey.BUTTON$CANCEL)}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={pending || (!isDelete && !value.trim())}
            className={cn(
              "h-9 rounded-xl px-3.5 text-sm font-medium disabled:opacity-50",
              isDelete
                ? "bg-status-error text-white hover:bg-status-error"
                : "bg-contrast text-contrast-foreground hover:opacity-90",
            )}
          >
            {isDelete ? t(I18nKey.WORKSPACE$DELETE) : t(actionKey)}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
