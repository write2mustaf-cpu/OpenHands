/**
 * Client tool the agent calls to run a command from the conversation ⋮ menu
 * without the user clicking it. The tool name and generated action kind follow
 * the same `ClientAction_<tool-name>` convention as the other Canvas client
 * tools.
 */
export const CONVERSATION_COMMAND_TOOL_NAME = "conversation_command";
export const CONVERSATION_COMMAND_ACTION_KIND =
  `ClientAction_${CONVERSATION_COMMAND_TOOL_NAME}` as const;

/**
 * Every command the ⋮ menu can show. The list is static so the tool schema can
 * advertise the ids at conversation start; the frontend registry decides which
 * ones are currently mounted and invocable.
 */
export const CONVERSATION_COMMAND_IDS = [
  "open-project",
  "repository-fusion",
  "attach-files",
  "project-file",
  "workspace-files",
  "build-project",
  "fix-errors",
  "run-tests",
  "review-code",
  "agent-tools",
  "plugins",
  "skills",
  "hooks",
  "terminal",
  "browser",
  "context-usage",
  "compact-context",
  "code-mode",
  "plan-mode",
  "settings-commands",
  "toggle-theme",
  "open-settings",
  "dictation",
] as const;

export type ConversationCommandId = (typeof CONVERSATION_COMMAND_IDS)[number];
