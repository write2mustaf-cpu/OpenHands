import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Package, Upload, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAppUploadStore } from "#/stores/app-upload-store";
import { analyzeApp, type AppAnalysis } from "#/utils/apk/analyze-app";
import { BrandButton } from "#/components/features/settings/brand-button";
import { I18nKey } from "#/i18n/declaration";

type Phase =
  | { kind: "idle" }
  | { kind: "analyzing"; stage: "reading" | "analyzing" }
  | { kind: "preview"; analysis: AppAnalysis; file: File }
  | { kind: "duplicate"; analysis: AppAnalysis; file: File; existingId: string }
  | { kind: "saving" }
  | { kind: "done"; name: string; appId: string }
  | { kind: "error"; message: string; file?: File };

export function UploadAppDialog() {
  const { t } = useTranslation();
  const { isOpen, closeDialog, openPanel, apps, load, saveApp } =
    useAppUploadStore();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  if (!isOpen) return null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setPhase({ kind: "analyzing", stage: "reading" });
    try {
      const analysis = await analyzeApp(file, (stage) =>
        setPhase({ kind: "analyzing", stage }),
      );
      setPhase({ kind: "preview", analysis, file });
    } catch (error) {
      setPhase({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
        file,
      });
    }
  };

  const save = async (
    analysis: AppAnalysis,
    file: File,
    replaceId?: string,
  ) => {
    setPhase({ kind: "saving" });
    try {
      const saved = await saveApp(
        analysis,
        file,
        analysis.fileNames,
        replaceId,
      );
      setPhase({ kind: "done", name: analysis.fileName, appId: saved.id });
    } catch (error) {
      setPhase({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
        file,
      });
    }
  };

  const confirm = (analysis: AppAnalysis, file: File) => {
    const existing = apps.find((app) => app.sha256 === analysis.sha256);
    if (existing)
      setPhase({ kind: "duplicate", analysis, file, existingId: existing.id });
    else void save(analysis, file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(I18nKey.UPLOAD_APP$TITLE)}
      data-testid="upload-app-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 safe-area-top safe-area-bottom"
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col gap-3 overflow-auto rounded-xl border border-border bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="size-5 text-text-tertiary" aria-hidden />
            <h2 className="text-base font-semibold text-contrast">
              {t(I18nKey.UPLOAD_APP$TITLE)}
            </h2>
          </div>
          <button
            type="button"
            aria-label={t(I18nKey.SUPPORT$CANCEL)}
            onClick={closeDialog}
            className="rounded p-1 text-muted hover:text-contrast"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <p className="flex items-start gap-2 rounded-lg border border-accent/40 bg-accent/10 p-3 text-xs text-markdown-alert-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t(I18nKey.UPLOAD_APP$OWNERSHIP_WARNING)}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".apk,.zip,application/vnd.android.package-archive,application/zip"
          className="hidden"
          data-testid="upload-app-input"
          onChange={(event) => void pick(event.target.files?.[0])}
        />

        {phase.kind === "idle" || phase.kind === "analyzing" ? (
          <div className="flex flex-wrap items-center gap-2">
            <BrandButton
              type="button"
              variant="primary"
              testId="upload-app-choose"
              onClick={() => inputRef.current?.click()}
            >
              <span className="inline-flex items-center gap-2">
                <Upload className="size-4" aria-hidden />
                {t(I18nKey.UPLOAD_APP$CHOOSE)}
              </span>
            </BrandButton>
            {phase.kind === "analyzing" ? (
              <span
                className="text-xs text-muted"
                data-testid="upload-app-progress"
              >
                {phase.stage === "reading"
                  ? t(I18nKey.UPLOAD_APP$READING)
                  : t(I18nKey.UPLOAD_APP$ANALYZING)}
              </span>
            ) : null}
          </div>
        ) : null}

        {phase.kind === "preview" ? (
          <>
            <Summary analysis={phase.analysis} />
            <div className="flex justify-end gap-2">
              <BrandButton
                type="button"
                variant="secondary"
                onClick={() => setPhase({ kind: "idle" })}
              >
                {t(I18nKey.SUPPORT$CANCEL)}
              </BrandButton>
              <BrandButton
                type="button"
                variant="primary"
                testId="upload-app-confirm"
                onClick={() => confirm(phase.analysis, phase.file)}
              >
                {t(I18nKey.UPLOAD_APP$CONFIRM)}
              </BrandButton>
            </div>
          </>
        ) : null}

        {phase.kind === "duplicate" ? (
          <>
            <Summary analysis={phase.analysis} />
            <p
              className="text-sm text-contrast"
              data-testid="upload-app-duplicate"
            >
              {t(I18nKey.UPLOAD_APP$DUPLICATE)}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <BrandButton
                type="button"
                variant="secondary"
                onClick={() => setPhase({ kind: "idle" })}
              >
                {t(I18nKey.SUPPORT$CANCEL)}
              </BrandButton>
              <BrandButton
                type="button"
                variant="secondary"
                onClick={() => void save(phase.analysis, phase.file)}
              >
                {t(I18nKey.UPLOAD_APP$KEEP_BOTH)}
              </BrandButton>
              <BrandButton
                type="button"
                variant="primary"
                testId="upload-app-replace"
                onClick={() =>
                  void save(phase.analysis, phase.file, phase.existingId)
                }
              >
                {t(I18nKey.UPLOAD_APP$REPLACE)}
              </BrandButton>
            </div>
          </>
        ) : null}

        {phase.kind === "saving" ? (
          <p className="text-sm text-muted" data-testid="upload-app-saving">
            {t(I18nKey.UPLOAD_APP$SAVING)}
          </p>
        ) : null}

        {phase.kind === "done" ? (
          <div className="flex flex-col gap-3" data-testid="upload-app-done">
            <p className="text-sm text-contrast">
              {phase.name} — {t(I18nKey.UPLOAD_APP$SAVED)}
            </p>
            <div className="flex justify-end">
              <BrandButton
                type="button"
                variant="primary"
                onClick={() => {
                  closeDialog();
                  openPanel(phase.appId);
                }}
              >
                {t(I18nKey.UPLOAD_APP$OPEN_EDITOR)}
              </BrandButton>
            </div>
          </div>
        ) : null}

        {phase.kind === "error" ? (
          <div className="flex flex-col gap-2" data-testid="upload-app-error">
            <p
              role="alert"
              className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
            >
              {phase.message}
            </p>
            <div className="flex justify-end gap-2">
              <BrandButton
                type="button"
                variant="secondary"
                onClick={() => setPhase({ kind: "idle" })}
              >
                {t(I18nKey.SUPPORT$CANCEL)}
              </BrandButton>
              {phase.file ? (
                <BrandButton
                  type="button"
                  variant="primary"
                  onClick={() => void pick(phase.file)}
                >
                  {t(I18nKey.UPLOAD_APP$RETRY)}
                </BrandButton>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Summary({ analysis }: { analysis: AppAnalysis }) {
  const { t } = useTranslation();
  const manifest = analysis.manifest;
  const rows: Array<[string, string]> = [
    [t(I18nKey.UPLOAD_APP$KIND), analysis.kind.toUpperCase()],
    [
      t(I18nKey.UPLOAD_APP$SIZE),
      `${(analysis.sizeBytes / 1024 / 1024).toFixed(2)} MB`,
    ],
    [t(I18nKey.UPLOAD_APP$FILES), String(analysis.entryCount)],
    [t(I18nKey.UPLOAD_APP$PACKAGE), manifest?.packageName ?? "—"],
    [
      t(I18nKey.UPLOAD_APP$VERSION),
      `${manifest?.versionName ?? "—"} (${manifest?.versionCode ?? "—"})`,
    ],
    [
      t(I18nKey.UPLOAD_APP$PERMISSIONS),
      manifest?.permissions.join(", ") || "—",
    ],
  ];
  return (
    <dl
      data-testid="upload-app-summary"
      className="grid gap-x-4 gap-y-1 rounded-lg border border-border bg-base-secondary p-3 text-xs sm:grid-cols-[9rem_1fr]"
    >
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="break-all text-contrast">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
