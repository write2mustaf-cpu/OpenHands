import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "#/components/features/settings/settings-switch";
import { SwitchSkeleton } from "#/components/features/settings/switch-skeleton";
import { useExperimentalFeatures } from "#/hooks/query/use-experimental-features";
import { useUpdateExperimentalFeature } from "#/hooks/mutation/use-update-experimental-feature";
import { I18nKey } from "#/i18n/declaration";
import { displayApiErrorToast } from "#/utils/custom-toast-handlers";

const EXPERIMENTAL_FEATURE_COPY: Record<
  string,
  { label: I18nKey; description: I18nKey }
> = {
  conversation_reactions: {
    label: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_CONVERSATION_REACTIONS_LABEL,
    description:
      I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_CONVERSATION_REACTIONS_DESCRIPTION,
  },
  ask_user: {
    label: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_ASK_USER_LABEL,
    description: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_ASK_USER_DESCRIPTION,
  },
  conversation_mentions: {
    label: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_CONVERSATION_MENTIONS_LABEL,
    description:
      I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_CONVERSATION_MENTIONS_DESCRIPTION,
  },
  message_edits: {
    label: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_MESSAGE_EDITS_LABEL,
    description:
      I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_MESSAGE_EDITS_DESCRIPTION,
  },
  factories: {
    label: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_FACTORIES_LABEL,
    description: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_FACTORIES_DESCRIPTION,
  },
  projects: {
    label: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_PROJECTS_LABEL,
    description: I18nKey.SETTINGS$EXPERIMENTAL_FEATURE_PROJECTS_DESCRIPTION,
  },
};

/**
 * Experimental features the user can turn on or off for themselves. The list and
 * fallback copy come from the agent server (`GET /api/settings/experimental`), so
 * a new experimental feature needs no Canvas change to appear here. Known
 * features use translated copy so the settings screen follows the app language.
 */
function ExperimentalSettingsScreen() {
  const { t, i18n } = useTranslation("openhands");
  const { data: features, isLoading, isError } = useExperimentalFeatures();
  const { mutate: updateExperimentalFeature, isPending } =
    useUpdateExperimentalFeature();

  if (isLoading) {
    return (
      <div data-testid="experimental-settings-screen">
        <SwitchSkeleton />
      </div>
    );
  }

  if (isError) {
    return (
      <div data-testid="experimental-settings-screen">
        <p className="text-sm text-danger">
          {t(I18nKey.SETTINGS$EXPERIMENTAL_LOAD_FAILED)}
        </p>
      </div>
    );
  }

  if (!features?.length) {
    return (
      <div data-testid="experimental-settings-screen">
        <p className="text-sm text-muted">
          {t(I18nKey.SETTINGS$EXPERIMENTAL_EMPTY)}
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="experimental-settings-screen"
      className="flex flex-col gap-6"
    >
      {features.map((feature) => {
        // English keeps the agent server's copy as the source of truth.
        const localized = i18n.language.startsWith("en")
          ? undefined
          : EXPERIMENTAL_FEATURE_COPY[feature.key];
        return (
          <div key={feature.key} className="flex flex-col gap-1">
            <SettingsSwitch
              testId={`experimental-switch-${feature.key}`}
              name={`experimental-switch-${feature.key}`}
              isToggled={feature.enabled}
              isDisabled={isPending}
              onToggle={(enabled) =>
                updateExperimentalFeature(
                  { key: feature.key, enabled },
                  {
                    onError: (error) =>
                      displayApiErrorToast(
                        error,
                        t(I18nKey.SETTINGS$EXPERIMENTAL_UPDATE_FAILED),
                      ),
                  },
                )
              }
            >
              <span dir={localized ? undefined : "auto"}>
                {localized ? t(localized.label) : feature.label}
              </span>
            </SettingsSwitch>
            <p
              className="max-w-prose text-xs text-muted"
              dir={localized ? undefined : "auto"}
            >
              {localized ? t(localized.description) : feature.description}
            </p>
          </div>
        );
      })}
      <p
        data-testid="experimental-notice"
        className="max-w-prose border-t border-border pt-4 text-xs text-muted"
      >
        {t(I18nKey.SETTINGS$EXPERIMENTAL_NOTICE)}
      </p>
    </div>
  );
}

export default ExperimentalSettingsScreen;
