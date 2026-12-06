import { useRef, useState } from "react";
import { Package, Upload, X, AlertTriangle, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAppUploadStore } from "#/stores/app-upload-store";
import { analyzeApp, type AppAnalysis } from "#/utils/apk/analyze-app";
import { BrandButton } from "#/components/features/settings/brand-button";
import { I18nKey } from "#/i18n/declaration";

type Phase =
  | { kind: "idle" }
  | { kind: "working"; stage: "reading" | "analyzing" }
  | { kind: "error"; message: string }
  | { kind: "done"; analysis: AppAnalysis };

export function UploadAppDialog() {
  const { t } = useTranslation();
  const { isOpen, closeDialog, apps, addApp, removeApp } = useAppUploadStore();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  if (!isOpen) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    cancelled.current = false;
    setPhase({ kind: "working", stage: "reading" });
    try {
      const analysis = await analyzeApp(file, (stage) => {
        if (!cancelled.current) setPhase({ kind: "working", stage });
      });
      if (cancelled.current) return;
      addApp(analysis);
      setPhase({ kind: "done", analysis });
    } catch (error) {
      setPhase({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="upload-app-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col gap-4 overflow-auto rounded-xl border border-border bg-surface p-5">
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

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".apk,.zip,application/vnd.android.package-archive,application/zip"
            className="hidden"
            data-testid="upload-app-input"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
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
          {phase.kind === "working" ? (
            <>
              <span
                className="text-xs text-muted"
                data-testid="upload-app-progress"
              >
                {phase.stage === "reading"
                  ? t(I18nKey.UPLOAD_APP$READING)
                  : t(I18nKey.UPLOAD_APP$ANALYZING)}
              </span>
              <BrandButton
                type="button"
                variant="secondary"
                onClick={() => {
                  cancelled.current = true;
                  setPhase({ kind: "idle" });
                }}
              >
                {t(I18nKey.SUPPORT$CANCEL)}
              </BrandButton>
            </>
          ) : null}
        </div>

        {phase.kind === "error" ? (
          <p
            role="alert"
            data-testid="upload-app-error"
            className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {phase.message}
          </p>
        ) : null}

        {phase.kind === "done" ? (
          <AnalysisSummary analysis={phase.analysis} />
        ) : null}

        {apps.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-contrast">
              {t(I18nKey.UPLOAD_APP$RECENT)}
            </h3>
            <ul className="flex flex-col gap-2" data-testid="upload-app-list">
              {apps.map((app) => (
                <li
                  key={app.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-base-secondary px-3 py-2 text-xs"
                >
                  <span className="truncate text-contrast">
                    {app.analysis.fileName}
                    <span className="ml-2 text-muted">
                      {app.analysis.manifest?.packageName ??
                        app.analysis.kind.toUpperCase()}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <code className="text-3xs text-muted">
                      {app.originalSha256.slice(0, 12)}
                    </code>
                    <button
                      type="button"
                      aria-label={t(I18nKey.UPLOAD_APP$REMOVE)}
                      onClick={() => removeApp(app.id)}
                      className="rounded p-1 text-muted hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function AnalysisSummary({ analysis }: { analysis: AppAnalysis }) {
  const { t } = useTranslation();
  const rows: Array<[string, string]> = [
    [t(I18nKey.UPLOAD_APP$KIND), analysis.kind.toUpperCase()],
    [
      t(I18nKey.UPLOAD_APP$SIZE),
      `${(analysis.sizeBytes / 1024 / 1024).toFixed(2)} MB`,
    ],
    [t(I18nKey.UPLOAD_APP$SHA), analysis.sha256],
    [t(I18nKey.UPLOAD_APP$FILES), String(analysis.entryCount)],
  ];
  if (analysis.manifest) {
    rows.push(
      [t(I18nKey.UPLOAD_APP$PACKAGE), analysis.manifest.packageName ?? "—"],
      [
        t(I18nKey.UPLOAD_APP$VERSION),
        `${analysis.manifest.versionName ?? "—"} (${analysis.manifest.versionCode ?? "—"})`,
      ],
      [
        t(I18nKey.UPLOAD_APP$SDK),
        `${analysis.manifest.minSdk ?? "—"} → ${analysis.manifest.targetSdk ?? "—"}`,
      ],
      [
        t(I18nKey.UPLOAD_APP$COMPONENTS),
        `${analysis.manifest.activities} / ${analysis.manifest.services} / ${analysis.manifest.receivers}`,
      ],
      [
        t(I18nKey.UPLOAD_APP$PERMISSIONS),
        analysis.manifest.permissions.join(", ") || "—",
      ],
    );
  }
  rows.push(
    [t(I18nKey.UPLOAD_APP$DEX), String(analysis.dexFiles)],
    [t(I18nKey.UPLOAD_APP$ABIS), analysis.nativeAbis.join(", ") || "—"],
    [
      t(I18nKey.UPLOAD_APP$SIGNED),
      analysis.hasSignature
        ? t(I18nKey.UPLOAD_APP$YES)
        : t(I18nKey.UPLOAD_APP$NO),
    ],
  );

  return (
    <section
      data-testid="upload-app-summary"
      className="flex flex-col gap-2 rounded-lg border border-border bg-base-secondary p-3"
    >
      <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[10rem_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="break-all text-contrast">{value}</dd>
          </div>
        ))}
      </dl>
      {analysis.warnings.length > 0 ? (
        <ul className="list-disc pl-5 text-xs text-markdown-alert-warning">
          {analysis.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
