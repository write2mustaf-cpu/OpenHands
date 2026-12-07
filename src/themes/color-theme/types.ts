import type { AgentServerUICssVariableName } from "#/styles/agent-server-ui-style-scope";

export type ColorThemeKey =
  | "ios"
  | "openhands-deepsea"
  | "openhands-neutral"
  | "openhands-neo"
  | "light-plus"
  | "solarized-light"
  | "paper";

export type ColorThemeAppearance = "dark" | "light";

export interface ColorThemeDefinition {
  label: string;
  appearance: ColorThemeAppearance;
  /**
   * Follow the operating system's light/dark preference. The light palette is
   * the base definition; `darkScale`, `darkHeroui` and `darkTokens` are emitted
   * inside `@media (prefers-color-scheme: dark)`.
   */
  auto?: boolean;
  /** Overrides for --cool-grey-* CSS custom properties (our semantic scale) */
  scale: Record<string, string>;
  /**
   * Overrides for --heroui-* CSS custom properties.
   * HeroUI stores colors as space-separated HSL channels ("H S% L%") so Tailwind
   * utilities like bg-default-200 resolve to hsl(var(--heroui-default-200)).
   * These vars are set by the heroui() plugin on :root, [data-theme=dark] at
   * build time, so they must be overridden at the same or lower specificity
   * from a later stylesheet to pick up theme changes at runtime.
   */
  heroui: Record<string, string>;
  /** Overrides for --oh-* semantic tokens such as brand / button colors. */
  tokens?: Partial<Record<AgentServerUICssVariableName, string>>;
  /** Dark appearance for an `auto` theme. */
  darkScale?: Record<string, string>;
  darkHeroui?: Record<string, string>;
  darkTokens?: Partial<Record<AgentServerUICssVariableName, string>>;
}
