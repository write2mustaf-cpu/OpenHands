import type { ClientToolSpec } from "./canvas-ui-client-tool";
import {
  CONVERSATION_COMMAND_DEFINITIONS,
  CONVERSATION_COMMAND_IDS,
  CONVERSATION_COMMAND_TOOL_NAME,
  type ConversationCommandDefinition,
} from "#/constants/conversation-commands";

function describeCommand(
  id: string,
  definition: ConversationCommandDefinition,
): string {
  const args = definition.args
    ? `; arguments: ${Object.entries(definition.args)
        .map(([name, spec]) => `${name} (${spec.type}, optional)`)
        .join(", ")}`
    : "";
  const permission =
    definition.permission === "read" ? "" : ` [${definition.permission}]`;
  return `- ${id}${permission}: ${definition.description}${args}`;
}

const AGENT_COMMAND_IDS = CONVERSATION_COMMAND_IDS.filter(
  (id) => CONVERSATION_COMMAND_DEFINITIONS[id].agentInvocable,
);

const CONVERSATION_COMMAND_DESCRIPTION = `Run a command from Agent Canvas's conversation ⋮ menu on the user's behalf, so they do not have to click it.

Use this for UI and mode actions the user asked for, such as opening the Files, Terminal, or Browser tab, switching between code and plan mode, changing the theme, compacting the context, or opening the skills/plugins/hooks settings.

Do not use it for work you can do with your own tools: build, test, review, and file edits should use your terminal/editor tools directly. Commands marked [destructive] and user-gesture commands (file pickers, dictation, prompt insertion) are refused; ask the user to run those from the menu.

Available commands:
${AGENT_COMMAND_IDS.map((id) =>
  describeCommand(id, CONVERSATION_COMMAND_DEFINITIONS[id]),
).join("\n")}`;

export const CONVERSATION_COMMAND_CLIENT_TOOL: ClientToolSpec = {
  name: CONVERSATION_COMMAND_TOOL_NAME,
  description: CONVERSATION_COMMAND_DESCRIPTION,
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      command_id: {
        type: "string",
        enum: [...AGENT_COMMAND_IDS],
        description: "Id of the ⋮ menu command to run.",
      },
      arguments: {
        type: "object",
        additionalProperties: true,
        description:
          "Arguments for the chosen command. Only the keys documented for that command are accepted; omit for commands without arguments.",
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
