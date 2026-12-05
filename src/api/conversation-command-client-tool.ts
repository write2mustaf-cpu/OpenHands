import type { ClientToolSpec } from "./canvas-ui-client-tool";
import {
  CONVERSATION_COMMAND_IDS,
  CONVERSATION_COMMAND_TOOL_NAME,
} from "#/constants/conversation-commands";

const CONVERSATION_COMMAND_DESCRIPTION = `Run a command from Agent Canvas's conversation ⋮ menu on the user's behalf, so they do not have to click it.

Use this for UI and mode actions the user asked for, such as opening the Files, Terminal, or Browser tab, switching between code and plan mode, changing the theme, compacting the context, or opening the skills/plugins/hooks settings.

Do not use it for work you can do with your own tools: build, test, review, and file edits should use your terminal/editor tools directly. File pickers, dictation, and prompt-insertion commands are user-gesture only and will be ignored.

Available command ids:
${CONVERSATION_COMMAND_IDS.map((id) => `- ${id}`).join("\n")}`;

export const CONVERSATION_COMMAND_CLIENT_TOOL: ClientToolSpec = {
  name: CONVERSATION_COMMAND_TOOL_NAME,
  description: CONVERSATION_COMMAND_DESCRIPTION,
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      command_id: {
        type: "string",
        enum: [...CONVERSATION_COMMAND_IDS],
        description: "Id of the ⋮ menu command to run.",
      },
    },
    required: ["command_id"],
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
};
