import type { SettingDefinition } from "./types";

/**
 * Language codes accepted by the app. Kept local so the engine does not pull
 * the i18n runtime (and its translation payload) into every importer.
 */
export const SETTING_LANGUAGES = [
  "en",
  "ja",
  "zh-CN",
  "zh-TW",
  "ko-KR",
  "no",
  "ar",
  "de",
  "fr",
  "it",
  "pt",
  "es",
  "ca",
  "tr",
  "uk",
  "id",
] as const;

export const SETTING_THEMES = [
  "openhands-deepsea",
  "openhands-neutral",
  "openhands-neo",
  "light-plus",
  "solarized-light",
  "paper",
] as const;

/**
 * Settings the engine may read and write. Every non-appearance key is a real
 * field on the Agent Server `Settings` object; `theme` is client-side.
 */
export const SETTING_DEFINITIONS: readonly SettingDefinition[] = [
  {
    key: "theme",
    group: "appearance",
    kind: "enum",
    values: SETTING_THEMES,
    defaultValue: "openhands-neutral",
  },
  {
    key: "language",
    group: "appearance",
    kind: "enum",
    values: SETTING_LANGUAGES,
    defaultValue: "en",
  },
  {
    key: "confirmation_mode",
    group: "conversation",
    kind: "boolean",
    defaultValue: false,
    sensitive: true,
  },
  {
    key: "security_analyzer",
    group: "conversation",
    kind: "string",
    defaultValue: "llm",
    sensitive: true,
  },
  {
    key: "max_iterations",
    group: "conversation",
    kind: "number",
    defaultValue: null,
  },
  {
    key: "max_budget_per_task",
    group: "conversation",
    kind: "number",
    defaultValue: null,
  },
  {
    key: "enable_default_condenser",
    group: "conversation",
    kind: "boolean",
    defaultValue: true,
  },
  {
    key: "condenser_max_size",
    group: "conversation",
    kind: "number",
    defaultValue: 240,
  },
  {
    key: "enable_sound_notifications",
    group: "appearance",
    kind: "boolean",
    defaultValue: false,
  },
  {
    key: "enable_proactive_conversation_starters",
    group: "conversation",
    kind: "boolean",
    defaultValue: false,
  },
  {
    key: "enable_solvability_analysis",
    group: "agent",
    kind: "boolean",
    defaultValue: false,
  },
  {
    key: "run_router_at_conversation_start",
    group: "agent",
    kind: "boolean",
    defaultValue: false,
  },
];

export const SETTING_DEFINITION_BY_KEY: ReadonlyMap<string, SettingDefinition> =
  new Map(
    SETTING_DEFINITIONS.map((definition) => [definition.key, definition]),
  );
