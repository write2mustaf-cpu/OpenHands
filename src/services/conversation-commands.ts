import type { ConversationCommandId } from "#/constants/conversation-commands";

export interface ConversationCommandRegistration {
  id: ConversationCommandId;
  run: () => void;
  /** User-gesture commands (file pickers, dictation) stay click-only. */
  agentInvocable?: boolean;
}

const registry = new Map<
  ConversationCommandId,
  ConversationCommandRegistration
>();

/**
 * Register the commands mounted by the active composer. Returns a disposer so
 * the caller can unregister exactly the commands it added.
 */
export function registerConversationCommands(
  commands: ConversationCommandRegistration[],
): () => void {
  commands.forEach((command) => registry.set(command.id, command));
  return () => {
    commands.forEach((command) => {
      if (registry.get(command.id) === command) registry.delete(command.id);
    });
  };
}

export function runConversationCommand(id: string): boolean {
  const command = registry.get(id as ConversationCommandId);
  if (!command || command.agentInvocable === false) return false;
  command.run();
  return true;
}

export function isConversationCommandAvailable(id: string): boolean {
  const command = registry.get(id as ConversationCommandId);
  return Boolean(command) && command?.agentInvocable !== false;
}
