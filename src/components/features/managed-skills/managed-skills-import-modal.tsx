import React from "react";
import { FileJson, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  ManagedSkillBackup,
  SkillImportMode,
  SkillImportResult,
} from "#/types/managed-skill";
import { I18nKey } from "#/i18n/declaration";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import {
  MODAL_MAX_WIDTH_VIEWPORT,
  ModalBody,
} from "#/components/shared/modals/modal-body";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import { cn } from "#/utils/utils";

interface ManagedSkillsImportModalProps {
  onClose: () => void;
  onImported: (result: SkillImportResult) => void;
}

export function ManagedSkillsImportModal({
  onClose,
  onImported,
}: ManagedSkillsImportModalProps) {
  const { t } = useTranslation("openhands");
  const importBackup = useManagedSkillsStore((state) => state.importBackup);
  const [backup, setBackup] = React.useState<ManagedSkillBackup | null>(null);
  const [fileName, setFileName] = React.useState("");
  const [mode, setMode] = React.useState<SkillImportMode>("merge");
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const readRequestRef = React.useRef(0);

  React.useEffect(
    () => () => {
      readRequestRef.current += 1;
    },
    [],
  );

  const readFile = async (file: File | null) => {
    if (!file) return;
    const requestId = readRequestRef.current + 1;
    readRequestRef.current = requestId;
    setFileName(file.name);
    setBackup(null);
    if (file.size > 2_000_000) {
      setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_TOO_LARGE));
      return;
    }
    setError(null);
    try {
      const text = await file.text();
      if (requestId !== readRequestRef.current) return;
      const parsed = JSON.parse(text) as ManagedSkillBackup;
      if (!Array.isArray(parsed.skills)) {
        setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT_INVALID));
        return;
      }
      setBackup(parsed);
    } catch {
      if (requestId === readRequestRef.current) {
        setError(t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT_INVALID));
      }
    }
  };

  const handleImport = () => {
    if (!backup) return;
    const result = importBackup(backup, mode);
    onImported(result);
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <ModalBody
        width="lg"
        testID="managed-skills-import-modal"
        className={cn(
          "items-stretch gap-4 border border-border",
          MODAL_MAX_WIDTH_VIEWPORT,
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT)}
            </h2>
            <p className="mt-1 text-xs leading-5 text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT_BODY)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(I18nKey.BUTTON$CLOSE)}
            className="flex size-8 items-center justify-center rounded-lg text-tertiary-alt hover:bg-surface-raised hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0] ?? null;
            input.value = "";
            void readFile(file);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-input bg-base-secondary p-4 text-center hover:border-primary/50"
        >
          <FileJson className="size-6 text-tertiary-alt" aria-hidden />
          <span className="text-sm text-foreground">
            {fileName || t(I18nKey.SETTINGS$SKILLS_MANAGER_INSTALL_CHOOSE_FILE)}
          </span>
        </button>

        {error ? (
          <p className="rounded-lg border border-feedback-error/30 bg-feedback-error/5 p-2.5 text-xs text-feedback-error">
            {error}
          </p>
        ) : null}

        {backup ? (
          <div className="space-y-2">
            <p className="text-xs text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_RESULT_COUNT, {
                count: String(backup.skills.length),
              })}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label
                className={cn(
                  "cursor-pointer rounded-xl border p-3 text-xs",
                  mode === "merge"
                    ? "border-primary/50 bg-primary/5"
                    : "border-border bg-base-secondary",
                )}
              >
                <input
                  type="radio"
                  name="import-mode"
                  value="merge"
                  checked={mode === "merge"}
                  onChange={() => setMode("merge")}
                  className="me-2 accent-primary"
                />
                <span className="font-medium text-foreground">
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT_MERGE)}
                </span>
              </label>
              <label
                className={cn(
                  "cursor-pointer rounded-xl border p-3 text-xs",
                  mode === "replace"
                    ? "border-primary/50 bg-primary/5"
                    : "border-border bg-base-secondary",
                )}
              >
                <input
                  type="radio"
                  name="import-mode"
                  value="replace"
                  checked={mode === "replace"}
                  onChange={() => setMode("replace")}
                  className="me-2 accent-primary"
                />
                <span className="font-medium text-foreground">
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT_REPLACE)}
                </span>
              </label>
            </div>
          </div>
        ) : null}

        <footer className="flex justify-end gap-2 border-t border-border pt-3">
          <BrandButton type="button" variant="secondary" onClick={onClose}>
            {t(I18nKey.BUTTON$CANCEL)}
          </BrandButton>
          <BrandButton
            type="button"
            variant="primary"
            isDisabled={!backup}
            onClick={handleImport}
          >
            {t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT)}
          </BrandButton>
        </footer>
      </ModalBody>
    </ModalBackdrop>
  );
}
