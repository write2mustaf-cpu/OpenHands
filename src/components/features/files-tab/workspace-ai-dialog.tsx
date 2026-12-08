import { useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { I18nKey } from "#/i18n/declaration";
import type { WorkspaceAiMode } from "#/utils/workspace-ai-prompts";
import { cn } from "#/utils/utils";

interface WorkspaceAiDialogProps {
  mode: WorkspaceAiMode;
  path?: string | null;
  selectionText?: string | null;
  selectedPaths: string[];
  initialInstruction?: string;
  onClose: () => void;
  onSend: (instruction: string) => Promise<void>;
}

const MODE_KEYS: Record<WorkspaceAiMode, I18nKey> = {
  file: I18nKey.WORKSPACE$AI_EDIT_FILE,
  selection: I18nKey.WORKSPACE$AI_EDIT_SELECTION,
  files: I18nKey.WORKSPACE$AI_EDIT_SELECTED_FILES,
  project: I18nKey.WORKSPACE$AI_EDIT_PROJECT,
  explain: I18nKey.WORKSPACE$AI_EXPLAIN,
  review: I18nKey.WORKSPACE$AI_REVIEW_CODE,
};

export function WorkspaceAiDialog({
  mode,
  path,
  selectionText,
  selectedPaths,
  initialInstruction = "",
  onClose,
  onSend,
}: WorkspaceAiDialogProps) {
  const { t } = useTranslation("openhands");
  const [instruction, setInstruction] = useState(initialInstruction);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (pendingRef.current) return;
    if (mode === "selection" && !selectionText?.trim()) {
      setError(t(I18nKey.WORKSPACE$AI_SELECTION_REQUIRED));
      return;
    }
    if (mode === "files" && selectedPaths.length === 0) {
      setError(t(I18nKey.WORKSPACE$MULTI_FILE_REQUIRED));
      return;
    }
    if (mode !== "project" && mode !== "files" && !path) {
      setError(t(I18nKey.WORKSPACE$ERROR));
      return;
    }
    if (mode !== "explain" && mode !== "review" && !instruction.trim()) {
      setError(t(I18nKey.WORKSPACE$AI_INSTRUCTION_REQUIRED));
      return;
    }
    setError(null);
    pendingRef.current = true;
    setPending(true);
    try {
      await onSend(instruction);
      onClose();
    } catch {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={pending ? undefined : onClose}
      closeOnEscape={!pending}
      closeOnBackdropClick={!pending}
      aria-label={t(MODE_KEYS[mode])}
    >
      <div className="w-[min(94vw,560px)] rounded-2xl border border-border bg-canvas-base p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-contrast/10 text-contrast">
            <Sparkles className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-content">
              {t(MODE_KEYS[mode])}
            </h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              {t(I18nKey.WORKSPACE$AI_PROMPT_DESCRIPTION)}
            </p>
          </div>
        </div>

        {path ? (
          <p className="mt-3 truncate rounded-lg bg-surface px-2.5 py-1.5 font-mono text-2xs text-text-secondary">
            {path}
          </p>
        ) : null}

        {mode === "files" && selectedPaths.length > 0 ? (
          <ul className="mt-2 max-h-24 space-y-1 overflow-y-auto rounded-lg bg-surface p-2 font-mono text-2xs text-text-secondary custom-scrollbar-always">
            {selectedPaths.map((selected) => (
              <li key={selected} className="truncate">
                {selected}
              </li>
            ))}
          </ul>
        ) : null}

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-muted">
          {t(I18nKey.WORKSPACE$AI_PROMPT_TITLE)}
          <textarea
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
            rows={5}
            dir="auto"
            placeholder={t(I18nKey.SUGGESTIONS$WHAT_TO_BUILD)}
            className="min-h-28 resize-y rounded-xl border border-border bg-surface px-3 py-2.5 text-sm leading-6 text-content outline-none focus:border-accent"
          />
        </label>

        {error ? (
          <p
            role="alert"
            className="mt-2 text-xs text-status-error dark:text-status-error"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex items-center justify-end gap-2">
          <div className="flex gap-2">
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
              disabled={pending}
              className={cn(
                "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-contrast px-4 text-sm font-medium text-contrast-foreground hover:opacity-90 disabled:opacity-50",
              )}
            >
              {pending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              {t(I18nKey.WORKSPACE$AI_SEND)}
            </button>
          </div>
        </div>
      </div>
    </ModalBackdrop>
  );
}
