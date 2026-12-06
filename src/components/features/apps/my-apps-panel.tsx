import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Copy, FileArchive, Pencil, Trash2, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAppUploadStore } from "#/stores/app-upload-store";
import { I18nKey } from "#/i18n/declaration";
import { BrandButton } from "#/components/features/settings/brand-button";
import type { StoredApp } from "#/utils/apk/app-storage";

export function MyAppsPanel({
  initialAppId,
  onClose,
}: {
  initialAppId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { apps, load, removeApp, renameApp, saveApp } = useAppUploadStore();
  const [selectedId, setSelectedId] = useState<string | undefined>(
    initialAppId,
  );

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => apps.find((app) => app.id === selectedId),
    [apps, selectedId],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(I18nKey.MY_APPS$TITLE)}
      data-testid="my-apps-panel"
      className="fixed inset-0 z-50 flex flex-col bg-canvas-base safe-area-top safe-area-bottom"
    >
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-base font-semibold text-contrast">
          {selected ? selected.name : t(I18nKey.MY_APPS$TITLE)}
        </h2>
        <div className="flex items-center gap-2">
          {selected ? (
            <button
              type="button"
              onClick={() => setSelectedId(undefined)}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-raised hover:text-contrast"
            >
              <ArrowRight className="size-4 rotate-180" aria-hidden />
              {t(I18nKey.MY_APPS$BACK)}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={t(I18nKey.MY_APPS$CLOSE)}
            onClick={onClose}
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-raised hover:text-contrast"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
      </header>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
        {apps.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted">
            {t(I18nKey.MY_APPS$EMPTY)}
          </p>
        ) : selected ? (
          <AppDetail
            app={selected}
            onRename={async () => {
              const name = window.prompt(
                t(I18nKey.MY_APPS$RENAME_PROMPT),
                selected.name,
              );
              if (name) await renameApp(selected.id, name);
            }}
            onDelete={async () => {
              if (
                !window.confirm(
                  t(I18nKey.MY_APPS$CONFIRM_DELETE, { name: selected.name }),
                )
              )
                return;
              await removeApp(selected.id);
              setSelectedId(undefined);
            }}
            onClone={async () => {
              const copy = await saveApp(
                { ...selected.analysis, fileName: `${selected.name} (copy)` },
                selected.blob,
                selected.files,
              );
              setSelectedId(copy.id);
            }}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {apps.map((app) => (
              <li key={app.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(app.id)}
                  data-testid={`my-apps-card-${app.id}`}
                  className="flex w-full items-start gap-3 rounded-xl border border-border bg-surface p-4 text-left hover:bg-surface-raised"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-base-secondary text-contrast">
                    <FileArchive className="size-5" aria-hidden />
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium text-contrast">
                      {app.name}
                    </span>
                    <span className="text-3xs text-muted">
                      {app.analysis.manifest?.versionName ?? "—"} ·{" "}
                      {(app.size / 1024 / 1024).toFixed(2)} MB
                    </span>
                    <span className="text-3xs text-text-dim">
                      {new Date(app.importedAt).toLocaleString()}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AppDetail({
  app,
  onDelete,
  onClone,
  onRename,
}: {
  app: StoredApp;
  onDelete: () => void | Promise<void>;
  onClone: () => void | Promise<void>;
  onRename: () => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const manifest = app.analysis.manifest;
  const rows: Array<[string, string]> = [
    [t(I18nKey.UPLOAD_APP$PACKAGE), manifest?.packageName ?? "—"],
    [
      t(I18nKey.UPLOAD_APP$VERSION),
      `${manifest?.versionName ?? "—"} (${manifest?.versionCode ?? "—"})`,
    ],
    [
      t(I18nKey.UPLOAD_APP$SDK),
      `${manifest?.minSdk ?? "—"} → ${manifest?.targetSdk ?? "—"}`,
    ],
    [t(I18nKey.UPLOAD_APP$FILES), String(app.files.length)],
    [t(I18nKey.UPLOAD_APP$SHA), app.sha256],
    [
      t(I18nKey.UPLOAD_APP$PERMISSIONS),
      manifest?.permissions.join(", ") || "—",
    ],
  ];

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold text-contrast">
          {t(I18nKey.MY_APPS$DETAIL)}
        </h3>
        <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[9rem_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="break-all text-contrast">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold text-contrast">
          {t(I18nKey.MY_APPS$FILES)}
        </h3>
        <ul className="max-h-72 overflow-y-auto font-mono text-2xs text-muted custom-scrollbar">
          {app.files.map((file) => (
            <li key={file} className="truncate py-0.5">
              {file}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold text-contrast">
          {t(I18nKey.MY_APPS$ACTIVITY)}
        </h3>
        <ul
          className="flex flex-col gap-1 text-2xs text-muted"
          data-testid="my-apps-activity"
        >
          {(app.activity ?? []).map((entry) => (
            <li key={`${entry.at}-${entry.action}`}>
              {new Date(entry.at).toLocaleString()} — {entry.action}
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-2">
        <BrandButton
          type="button"
          variant="secondary"
          onClick={() => void onRename()}
        >
          <span className="inline-flex items-center gap-2">
            <Pencil className="size-4" aria-hidden />
            {t(I18nKey.MY_APPS$RENAME)}
          </span>
        </BrandButton>
        <BrandButton
          type="button"
          variant="secondary"
          onClick={() => void onClone()}
        >
          <span className="inline-flex items-center gap-2">
            <Copy className="size-4" aria-hidden />
            {t(I18nKey.MY_APPS$CLONE)}
          </span>
        </BrandButton>
        <BrandButton
          type="button"
          variant="danger"
          onClick={() => void onDelete()}
        >
          <span className="inline-flex items-center gap-2">
            <Trash2 className="size-4" aria-hidden />
            {t(I18nKey.MY_APPS$DELETE)}
          </span>
        </BrandButton>
      </div>
    </div>
  );
}
