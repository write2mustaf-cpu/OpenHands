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
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";

export { SUPPORT_EMAIL, SHAM_CASH_SUPPORT_ID };

type CopyTarget = "email" | "sham-cash";

const COPIED_STATE_MS = 2000;

function SupportSettingsScreen() {
  const { t } = useTranslation("openhands");
  const [copied, setCopied] = useState<CopyTarget | null>(null);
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
    </div>
  );
}

export default SupportSettingsScreen;
