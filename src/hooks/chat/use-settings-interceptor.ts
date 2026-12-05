import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useSettingsEngine } from "#/hooks/use-settings-engine";
import {
  executeSettingsCommand,
  type SettingsCommandResult,
} from "#/services/settings-engine";
import { parseSettingsCommand } from "#/utils/settings-command";
import {
  displayErrorToast,
  displaySuccessToast,
  displayWarningToast,
} from "#/utils/custom-toast-handlers";
import { I18nKey } from "#/i18n/declaration";

function formatValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return value;
  return String(value);
}

/**
 * Intercepts `/settings ...` submissions and runs them against the settings
 * engine. Everything else falls through to `onSubmit`.
 */
export const useSettingsInterceptor = (onSubmit: (message: string) => void) => {
  const engine = useSettingsEngine();
  const { t } = useTranslation();

  return useCallback(
    (message: string) => {
      const command = parseSettingsCommand(message);
      if (!command) {
        onSubmit(message);
        return;
      }

      const showResult = (result: SettingsCommandResult) => {
        switch (result.status) {
          case "listed":
            displaySuccessToast(
              t(I18nKey.SETTINGS_ENGINE$LIST, {
                count: result.entries.length,
              }),
            );
            break;
          case "value":
            if (result.value === undefined) {
              displayErrorToast(
                t(I18nKey.SETTINGS_ENGINE$UNKNOWN_KEY, { key: result.key }),
              );
            } else {
              displaySuccessToast(
                t(I18nKey.SETTINGS_ENGINE$VALUE, {
                  key: result.key,
                  value: formatValue(result.value),
                }),
              );
            }
            break;
          case "updated":
            displaySuccessToast(
              t(I18nKey.SETTINGS_ENGINE$UPDATED, {
                key: result.key,
                value: formatValue(result.value),
              }),
            );
            break;
          case "unchanged":
            displayWarningToast(
              t(I18nKey.SETTINGS_ENGINE$UNCHANGED, {
                key: result.key,
                value: formatValue(result.value),
              }),
            );
            break;
          case "reset":
            displaySuccessToast(
              result.keys.length === 0
                ? t(I18nKey.SETTINGS_ENGINE$UNCHANGED_DEFAULTS)
                : t(I18nKey.SETTINGS_ENGINE$RESET, {
                    keys: result.keys.join(", "),
                  }),
            );
            break;
          case "confirmation-required":
            displayWarningToast(
              t(I18nKey.SETTINGS_ENGINE$CONFIRM_REQUIRED, {
                key: result.key ?? t(I18nKey.SETTINGS_ENGINE$ALL_SETTINGS),
              }),
            );
            break;
          case "unknown-key":
            displayErrorToast(
              t(I18nKey.SETTINGS_ENGINE$UNKNOWN_KEY, { key: result.key }),
            );
            break;
          case "invalid-value":
            displayErrorToast(
              t(I18nKey.SETTINGS_ENGINE$INVALID_VALUE, {
                key: result.key,
                expected: result.expected,
              }),
            );
            break;
          case "reverted":
            displaySuccessToast(
              t(I18nKey.SETTINGS_ENGINE$REVERTED, {
                key: result.key,
                value: formatValue(result.value),
              }),
            );
            break;
          case "history":
            if (result.entries.length === 0) {
              displayWarningToast(t(I18nKey.SETTINGS_ENGINE$HISTORY_EMPTY));
            } else {
              displaySuccessToast(
                result.entries
                  .slice(-5)
                  .map(
                    (entry) =>
                      `${entry.key}: ${formatValue(entry.from)} → ${formatValue(entry.to)}`,
                  )
                  .join("\n"),
              );
            }
            break;
          case "nothing-to-undo":
            displayWarningToast(t(I18nKey.SETTINGS_ENGINE$NOTHING_TO_UNDO));
            break;
          default:
            displayWarningToast(t(I18nKey.SETTINGS_ENGINE$USAGE));
        }
      };

      void executeSettingsCommand(engine, command)
        .then(showResult)
        .catch((error: unknown) => {
          displayErrorToast(
            error instanceof Error ? error.message : t(I18nKey.COMMON$ERROR),
          );
        });
    },
    [engine, onSubmit, t],
  );
};
