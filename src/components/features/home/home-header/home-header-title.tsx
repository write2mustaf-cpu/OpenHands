import { useTranslation } from "react-i18next";
import { Typography } from "#/ui/typography";
import { I18nKey } from "#/i18n/declaration";
import OpenHandsLogo from "#/assets/branding/openhands-logo-white.svg?react";

export function HomeHeaderTitle() {
  const { t } = useTranslation("openhands");

  return (
    <div
      data-testid="home-header-title"
      className="flex w-full flex-col items-center gap-3 py-2"
    >
      <span className="mb-1 flex size-12 items-center justify-center rounded-2xl bg-logo shadow-sm">
        <OpenHandsLogo className="h-6 w-auto" aria-hidden />
      </span>
      <Typography.H1 className="w-full text-balance text-center text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
        {t(I18nKey.HOME$WHAT_TO_WORK_ON)}
      </Typography.H1>
      <p
        data-testid="home-header-subtitle"
        className="max-w-lg text-center text-sm leading-6 text-text-secondary"
      >
        {t(I18nKey.HOME$ENGINEERING_TASKS_SUBHEADER)}
      </p>
    </div>
  );
}
