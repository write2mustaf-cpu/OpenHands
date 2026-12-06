import { useMemo, useRef } from "react";
import { useSettings } from "#/hooks/query/use-settings";
import { useSaveSettings } from "#/hooks/mutation/use-save-settings";
import {
  getActiveColorTheme,
  setColorTheme,
  type ColorThemeKey,
} from "#/themes/color-themes";
import { SettingsEngine, type SettingValue } from "#/services/settings-engine";
import { SETTING_DEFINITION_BY_KEY } from "#/services/settings-engine/registry";
import { usePreferencesStore } from "#/stores/preferences-store";

/**
 * Builds the settings engine against the active backend settings and the
 * client-side color theme. History lives in localStorage, so the engine
 * instance can be recreated without losing undo.
 */
export function useSettingsEngine(): SettingsEngine {
  const { data: settings } = useSettings();
  const { mutateAsync: saveSettings } = useSaveSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  return useMemo(
    () =>
      new SettingsEngine({
        read: () => ({
          ...(settingsRef.current as Record<string, unknown> | undefined),
          ...usePreferencesStore.getState().values,
          theme: getActiveColorTheme(),
        }),
        write: async (key: string, value: SettingValue) => {
          if (key === "theme") {
            setColorTheme(value as ColorThemeKey);
            usePreferencesStore.getState().setValue(key, value);
            return;
          }
          if (SETTING_DEFINITION_BY_KEY.get(key)?.storage === "client") {
            usePreferencesStore.getState().setValue(key, value);
            return;
          }
          await saveSettings({ [key]: value });
        },
      }),
    [saveSettings],
  );
}
