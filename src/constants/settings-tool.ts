/** Client tool the agent uses to read and change app settings. */
export const SETTINGS_TOOL_NAME = "settings";
export const SETTINGS_ACTION_KIND =
  `ClientAction_${SETTINGS_TOOL_NAME}` as const;

/** Prefix of the user message that carries a settings outcome to the agent. */
export const SETTINGS_RESULT_PREFIX = "[settings] ";

export const SETTINGS_TOOL_ACTIONS = [
  "list_settings",
  "get_setting",
  "set_setting",
  "reset_setting",
  "undo_setting",
  "history",
] as const;

export type SettingsToolActionName = (typeof SETTINGS_TOOL_ACTIONS)[number];
