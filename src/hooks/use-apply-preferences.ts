import React from "react";

import { usePreferencesStore } from "#/stores/preferences-store";
import {
  readPersistedColorTheme,
  setColorTheme,
} from "#/themes/color-theme/runtime";
import { COLOR_THEMES } from "#/themes/color-theme/definitions";
import type { ColorThemeKey } from "#/themes/color-theme/types";

/**
 * Applies device preferences that need DOM state: theme, text direction, text
 * scale, accent color, density and motion. Values without a consumer yet stay
 * stored only.
 */
export function applyPreferencesToDocument(
  values: Record<string, unknown>,
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const scale = Number(values.font_scale);
  if (Number.isFinite(scale) && scale > 0) {
    root.style.fontSize = `${Math.round(16 * scale)}px`;
  } else {
    root.style.removeProperty("font-size");
  }

  const accent = values.accent_color;
  if (typeof accent === "string" && /^#[0-9a-f]{3,8}$/i.test(accent)) {
    root.style.setProperty("--app-accent-color", accent);
  } else {
    root.style.removeProperty("--app-accent-color");
  }

  const theme = values.theme;
  if (
    typeof theme === "string" &&
    Object.hasOwn(COLOR_THEMES, theme) &&
    readPersistedColorTheme() !== theme
  ) {
    setColorTheme(theme as ColorThemeKey);
  }

  const direction = values.text_direction;
  if (direction === "rtl" || direction === "ltr") {
    root.dir = direction;
  }

  root.dataset.density =
    values.density === "compact" ? "compact" : "comfortable";
  root.dataset.animations = values.animations === false ? "off" : "on";
}

export function useApplyPreferences(): void {
  const values = usePreferencesStore((state) => state.values);

  React.useEffect(() => {
    applyPreferencesToDocument(values);
  }, [values]);
}
