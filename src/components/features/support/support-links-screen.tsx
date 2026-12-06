import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  Copy,
  ExternalLink,
  Share2,
  Heart,
  Mail,
  Send,
  Users,
  Wallet,
  Code2,
  ShieldCheck,
  FileText,
  Info,
  AlertTriangle,
} from "lucide-react";
import { BrandButton } from "#/components/features/settings/brand-button";
import { Typography } from "#/ui/typography";
import { I18nKey } from "#/i18n/declaration";
import {
  FACEBOOK_URL,
  SHAM_CASH_SUPPORT_ID,
  SUPPORT_EMAIL,
  TELEGRAM_CHANNEL_URL,
  TELEGRAM_GROUP_URL,
} from "#/constants/support";
import { copyToClipboard } from "#/utils/copy-to-clipboard";
import {
  APP_VERSION,
  OFFICIAL_REPOSITORY_URL,
  REPOSITORY_FEATURE_URL,
  REPOSITORY_ISSUES_URL,
} from "#/constants/app-info";
import { buildDiagnosticsReport } from "#/utils/diagnostics";
import {
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";

export { SUPPORT_EMAIL, SHAM_CASH_SUPPORT_ID };

type CopyTarget = "email" | "sham-cash";

const COPIED_STATE_MS = 2000;

function SupportSettingsScreen() {
  const { t } = useTranslation("openhands");
  const [copied, setCopied] = useState<CopyTarget | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  const copyValue = async (target: CopyTarget, value: string) => {
    const succeeded = await copyToClipboard(value);
    if (!succeeded) {
      displayErrorToast(t(I18nKey.SETTINGS$SUPPORT_COPY_FAILED));
      return;
    }

    displaySuccessToast(t(I18nKey.SETTINGS$SUPPORT_COPIED));
    setCopied(target);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopied(null), COPIED_STATE_MS);
  };

  const copyLabel = (target: CopyTarget) =>
    copied === target
      ? t(I18nKey.SETTINGS$SUPPORT_COPIED)
      : t(I18nKey.SETTINGS$SUPPORT_COPY);

  const copyIcon = (target: CopyTarget) =>
    copied === target ? (
      <Check className="size-4" aria-hidden />
    ) : (
      <Copy className="size-4" aria-hidden />
    );

  return (
    <div
      data-testid="support-settings-screen"
      className="flex max-w-2xl flex-col gap-5"
    >
      <p data-testid="support-intro" className="text-sm text-muted">
        {t(I18nKey.SETTINGS$SUPPORT_INTRO)}
      </p>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Mail className="size-4 text-text-tertiary" aria-hidden />
          <Typography.H3>
            {t(I18nKey.SETTINGS$SUPPORT_EMAIL_LABEL)}
          </Typography.H3>
        </div>
        <p className="text-xs text-muted">
          {t(I18nKey.SETTINGS$SUPPORT_EMAIL_HINT)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code
            data-testid="support-email"
            dir="ltr"
            className="min-w-0 break-all rounded-lg border border-border bg-base-secondary px-3 py-2 font-mono text-xs text-contrast"
          >
            {SUPPORT_EMAIL}
          </code>
          <BrandButton
            testId="support-copy-email"
            type="button"
            variant="secondary"
            onClick={() => copyValue("email", SUPPORT_EMAIL)}
            startContent={copyIcon("email")}
          >
            {copyLabel("email")}
          </BrandButton>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="inline-flex h-9 items-center rounded-lg border border-border-input bg-base-secondary px-3 text-sm text-contrast hover:bg-surface-raised"
          >
            {t(I18nKey.SETTINGS$SUPPORT_EMAIL_CTA)}
          </a>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Wallet className="size-4 text-text-tertiary" aria-hidden />
          <Typography.H3>
            {t(I18nKey.SETTINGS$SUPPORT_SHAM_CASH_LABEL)}
          </Typography.H3>
        </div>
        <p className="text-xs text-muted">
          {t(I18nKey.SETTINGS$SUPPORT_SHAM_CASH_HINT)}
        </p>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted">
            {t(I18nKey.SETTINGS$SUPPORT_SHAM_CASH_ID_LABEL)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <code
              data-testid="support-sham-cash-id"
              dir="ltr"
              className="min-w-0 break-all rounded-lg border border-border bg-base-secondary px-3 py-2 font-mono text-xs text-contrast"
            >
              {SHAM_CASH_SUPPORT_ID}
            </code>
            <BrandButton
              testId="support-copy-sham-cash"
              type="button"
              variant="secondary"
              onClick={() => copyValue("sham-cash", SHAM_CASH_SUPPORT_ID)}
              startContent={copyIcon("sham-cash")}
            >
              {copyLabel("sham-cash")}
            </BrandButton>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Send className="size-4 text-text-tertiary" aria-hidden />
          <Typography.H3>
            {t(I18nKey.SETTINGS$SUPPORT_SOCIAL_TITLE)}
          </Typography.H3>
        </div>
        <p className="text-xs text-muted">
          {t(I18nKey.SETTINGS$SUPPORT_SOCIAL_HINT)}
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <a
            href={TELEGRAM_CHANNEL_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Send className="size-4" aria-hidden />
              {t(I18nKey.SETTINGS$SUPPORT_TELEGRAM_CHANNEL)}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
          <a
            href={TELEGRAM_GROUP_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Users className="size-4" aria-hidden />
              {t(I18nKey.SETTINGS$SUPPORT_TELEGRAM_GROUP)}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
          <a
            href={FACEBOOK_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Share2 className="size-4" aria-hidden />
              {t(I18nKey.SETTINGS$SUPPORT_FACEBOOK)}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Heart className="size-4 text-text-tertiary" aria-hidden />
          <Typography.H3>
            {t(I18nKey.SETTINGS$SUPPORT_THANKS_TITLE)}
          </Typography.H3>
        </div>
        <p data-testid="support-thanks" className="text-sm text-muted">
          {t(I18nKey.SETTINGS$SUPPORT_THANKS_BODY)}
        </p>
        <p data-testid="support-optional-note" className="text-xs text-muted">
          {t(I18nKey.SETTINGS$SUPPORT_OPTIONAL_NOTE)}
        </p>
      </section>

      <section
        data-testid="support-links-repository"
        className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5"
      >
        <div className="flex items-center gap-2">
          <Code2 className="size-4 text-text-tertiary" aria-hidden />
          <Typography.H3>{t(I18nKey.SUPPORT$REPO_LABEL)}</Typography.H3>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href={OFFICIAL_REPOSITORY_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border-input bg-base-secondary px-3 text-sm text-contrast hover:bg-surface-raised"
          >
            {t(I18nKey.SUPPORT$REPO_CTA)}
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
          <span data-testid="support-version" className="text-xs text-muted">
            {t(I18nKey.SUPPORT$VERSION_LABEL)}: {APP_VERSION}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            data-testid="support-report-problem"
            onClick={() => setReportOpen(true)}
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="size-4" aria-hidden />
              {t(I18nKey.SUPPORT$REPORT_LABEL)}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </button>
          <a
            href={REPOSITORY_FEATURE_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-between gap-2 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-sm text-contrast hover:bg-surface-raised"
          >
            <span className="inline-flex items-center gap-2">
              <Info className="size-4" aria-hidden />
              {t(I18nKey.SUPPORT$FEATURE_LABEL)}
            </span>
            <ExternalLink className="size-3.5 opacity-60" aria-hidden />
          </a>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-contrast">
            <ShieldCheck className="size-4 text-text-tertiary" aria-hidden />
            {t(I18nKey.SUPPORT$PRIVACY_LABEL)}
          </summary>
          <p className="mt-2 text-sm text-muted">
            {t(I18nKey.SUPPORT$PRIVACY_BODY)}
          </p>
        </details>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-contrast">
            <FileText className="size-4 text-text-tertiary" aria-hidden />
            {t(I18nKey.SUPPORT$TERMS_LABEL)}
          </summary>
          <p className="mt-2 text-sm text-muted">
            {t(I18nKey.SUPPORT$TERMS_BODY)}
          </p>
        </details>
      </section>

      {reportOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="support-report-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="flex w-full max-w-lg flex-col gap-3 rounded-xl border border-border bg-surface p-5">
            <Typography.H3>{t(I18nKey.SUPPORT$REPORT_LABEL)}</Typography.H3>
            <p className="text-sm text-muted">
              {t(I18nKey.SUPPORT$DIAGNOSTICS_CONSENT)}
            </p>
            <pre
              dir="ltr"
              className="max-h-56 overflow-auto rounded-lg border border-border bg-base-secondary p-3 text-xs text-contrast"
            >
              {buildDiagnosticsReport()}
            </pre>
            <div className="flex justify-end gap-2">
              <BrandButton
                type="button"
                variant="secondary"
                onClick={() => setReportOpen(false)}
              >
                {t(I18nKey.SUPPORT$CANCEL)}
              </BrandButton>
              <BrandButton
                type="button"
                variant="primary"
                testId="support-report-continue"
                onClick={() => {
                  const body = encodeURIComponent(buildDiagnosticsReport());
                  window.open(
                    `${REPOSITORY_ISSUES_URL}?body=${body}`,
                    "_blank",
                    "noopener,noreferrer",
                  );
                  setReportOpen(false);
                }}
              >
                {t(I18nKey.SUPPORT$CONTINUE)}
              </BrandButton>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default SupportSettingsScreen;
