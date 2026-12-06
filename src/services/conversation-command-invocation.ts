import { CONVERSATION_COMMAND_RESULT_PREFIX } from "#/constants/conversation-commands";
import type { ConversationCommandAction } from "#/types/agent-server/core/base/action";
import { postClientToolResult } from "./client-tool-result";
import { executeConversationCommand } from "./conversation-commands";

/**
 * Execute an agent-invoked ⋮ menu command.
 *
 * Successes stay silent — the UI change is the feedback, and posting a message
 * would run the agent again for nothing. Refusals (unavailable, gesture-only,
 * destructive, bad arguments) are handed back so the agent can correct itself
 * or ask the user instead of assuming the command ran.
 */
export async function handleConversationCommandAction(
  action: ConversationCommandAction,
  conversationId: string | null,
): Promise<void> {
  const result = executeConversationCommand(action.command_id, {
    source: "agent",
    args: action.arguments,
  });
  if (result.ok || !conversationId) return;

  await postClientToolResult(
    conversationId,
    CONVERSATION_COMMAND_RESULT_PREFIX,
    result,
  ).catch((error) => {
    console.warn(
      "[conversation-command] Failed to report the command result:",
      error,
    );
  });
}
