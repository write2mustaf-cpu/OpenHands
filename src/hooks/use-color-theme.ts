import React from "react";
import {
  COLOR_THEMES,
  DEFAULT_COLOR_THEME,
  getActiveColorTheme,
  getPreferredDark,
  subscribeColorTheme,
  subscribePreferredDark,
} from "#/themes/color-themes";

/** The prerendered shell is dark; hydrate against it, then switch to the OS. */
const getServerPreferredDark = () => true;

export function useColorTheme() {
  const theme = React.useSyncExternalStore(
    subscribeColorTheme,
    getActiveColorTheme,
    () => DEFAULT_COLOR_THEME,
  );
  // An `auto` theme's appearance depends on the OS preference, which is not
  // part of the theme key; subscribe so consumers re-render when it flips.
  React.useSyncExternalStore(
    subscribePreferredDark,
    getPreferredDark,
    getServerPreferredDark,
  );
  return theme;
}

export function useColorThemeAppearance() {
  const theme = useColorTheme();
  const prefersDark = React.useSyncExternalStore(
    subscribePreferredDark,
    getPreferredDark,
    getServerPreferredDark,
  );
  const definition = COLOR_THEMES[theme];
  return definition.auto
    ? prefersDark
      ? "dark"
      : "light"
    : definition.appearance;
}
