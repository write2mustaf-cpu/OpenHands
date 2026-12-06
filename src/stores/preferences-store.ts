import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { SETTING_DEFINITIONS } from "#/services/settings-engine/registry";
import type { SettingValue } from "#/services/settings-engine/types";

function defaultValues(): Record<string, SettingValue> {
  return Object.fromEntries(
    SETTING_DEFINITIONS.filter(
      (definition) => definition.storage === "client",
    ).map((definition) => [definition.key, definition.defaultValue]),
  );
}

interface PreferencesState {
  values: Record<string, SettingValue>;
  setValue: (key: string, value: SettingValue) => void;
  resetValue: (key: string) => void;
}

/**
 * Client-side settings (appearance, editor, repositories, ...). The settings
 * engine reads and writes them here; the UI only applies them.
 */
export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      values: defaultValues(),
      setValue: (key, value) =>
        set((state) => ({ values: { ...state.values, [key]: value } })),
      resetValue: (key) =>
        set((state) => {
          const definition = SETTING_DEFINITIONS.find(
            (candidate) => candidate.key === key,
          );
          if (!definition) return state;
          return {
            values: { ...state.values, [key]: definition.defaultValue },
          };
        }),
    }),
    {
      name: "openhands-preferences",
      storage: createJSONStorage(() => localStorage),
      merge: (persisted, current) => {
        const stored =
          (persisted as Partial<PreferencesState> | undefined)?.values ?? {};
        return { ...current, values: { ...defaultValues(), ...stored } };
      },
    },
  ),
);

export function getPreference(key: string): SettingValue | undefined {
  return usePreferencesStore.getState().values[key];
}
