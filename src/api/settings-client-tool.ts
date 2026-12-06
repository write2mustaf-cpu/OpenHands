import type { ClientToolSpec } from "./canvas-ui-client-tool";
import {
  SETTINGS_TOOL_ACTIONS,
  SETTINGS_TOOL_NAME,
} from "#/constants/settings-tool";

const SETTINGS_TOOL_DESCRIPTION = `Read and change Agent Canvas settings. This is the only way to change settings: the app has no settings screen, so the user asks in normal language and you apply it here.

Actions:
- list_settings: every setting with its current value, type, allowed values, default and whether it is sensitive.
- get_setting: one setting by key.
- set_setting: change one setting (key + value). Applied immediately; confirm in one short sentence afterwards.
- reset_setting: restore one key, or every key when no key is given, to its default.
- undo_setting: revert the most recent change.
- history: recent changes, newest last.

Sensitive settings (tokens, destructive behaviour, app lock) need the user's confirmation: call set_setting without confirm, then ask the user to confirm in the conversation. Only after they agree, call it again with confirm: true. Never invent a confirmation.

Prefer the user's words for values: "make it dark" → theme, "bigger text" → font_scale, "turn on autosave" → autosave.`;

export const SETTINGS_CLIENT_TOOL: ClientToolSpec = {
  name: SETTINGS_TOOL_NAME,
  description: SETTINGS_TOOL_DESCRIPTION,
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      action: {
        type: "string",
        enum: [...SETTINGS_TOOL_ACTIONS],
        description: "Operation to perform.",
      },
      key: {
        type: "string",
        description:
          "Setting key for get_setting, set_setting or reset_setting.",
      },
      value: {
        description:
          "New value for set_setting: string, number, boolean or null.",
      },
      confirm: {
        type: "boolean",
        description:
          "True only after the user explicitly confirmed a sensitive change.",
      },
    },
    required: ["action"],
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
};
