import {
  getConversationCommandDefinition,
  type ConversationCommandDefinition,
  type ConversationCommandId,
} from "#/constants/conversation-commands";
import { useConversationCommandLogStore } from "#/stores/conversation-command-log-store";

export type ConversationCommandArgs = Record<string, unknown>;

export interface ConversationCommandRegistration {
  id: ConversationCommandId;
  /**
   * Run the command. Returning a function registers it as this run's undo, for
   * commands whose inverse depends on the state at run time (a theme toggle
   * must restore the theme that was active, not just toggle again).
   */
  run: (
    args?: ConversationCommandArgs,
  ) => void | Promise<void> | (() => void | Promise<void>);
  /** Reverts a `write` command; the change log offers it as undo. */
  undo?: (args?: ConversationCommandArgs) => void | Promise<void>;
  /** Overrides the registry entry when availability varies at runtime. */
  agentInvocable?: boolean;
}

export type ConversationCommandFailureReason =
  | "unavailable"
  | "agent-not-allowed"
  | "confirmation-required"
  | "invalid-arguments"
  | "failed";

export type ConversationCommandResult =
  | { ok: true; commandId: ConversationCommandId }
  | {
      ok: false;
      commandId: string;
      reason: ConversationCommandFailureReason;
      message: string;
    };

export interface ConversationCommandRunOptions {
  source?: "user" | "agent";
  args?: ConversationCommandArgs;
}

const registry = new Map<
  ConversationCommandId,
  ConversationCommandRegistration
>();
const undoByEntryId = new Map<string, () => void | Promise<void>>();
let entrySequence = 0;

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

function validateArguments(
  id: string,
  definition: ConversationCommandDefinition,
  args: ConversationCommandArgs | undefined,
): string | null {
  if (!args) return null;
  for (const [key, value] of Object.entries(args)) {
    const spec = definition.args?.[key];
    if (!spec) {
      return `Unknown argument "${key}" for "${id}".`;
    }
    if (typeof value !== spec.type) {
      return `Argument "${key}" of "${id}" must be a ${spec.type}.`;
    }
  }
  return null;
}

function logRun(
  id: ConversationCommandId,
  definition: ConversationCommandDefinition,
  options: ConversationCommandRunOptions,
  undo: (() => void | Promise<void>) | undefined,
) {
  const entryId = `${id}:${Date.now()}:${entrySequence++}`;
  useConversationCommandLogStore.getState().record({
    id: entryId,
    commandId: id,
    source: options.source ?? "user",
    permission: definition.permission,
    at: Date.now(),
    args: options.args,
  });
  if (undo) undoByEntryId.set(entryId, undo);
}

/**
 * Run a menu command through the shared registry.
 *
 * User runs may do anything the menu offers. Agent runs are limited to
 * non-destructive, non-gesture commands so the agent can never silently remove
 * state; it is told to ask the user instead.
 */
export function executeConversationCommand(
  id: string,
  options: ConversationCommandRunOptions = {},
): ConversationCommandResult {
  const commandId = id as ConversationCommandId;
  const definition = getConversationCommandDefinition(id);
  const command = registry.get(commandId);
  if (!definition || !command) {
    return {
      ok: false,
      commandId: id,
      reason: "unavailable",
      message: `"${id}" is not available in this conversation right now.`,
    };
  }

  const source = options.source ?? "user";
  const agentInvocable = command.agentInvocable ?? definition.agentInvocable;
  if (source === "agent" && !agentInvocable) {
    return {
      ok: false,
      commandId: id,
      reason: "agent-not-allowed",
      message: `"${id}" needs a user gesture. Ask the user to run it from the ⋮ menu.`,
    };
  }
  if (source === "agent" && definition.permission === "destructive") {
    return {
      ok: false,
      commandId: id,
      reason: "confirmation-required",
      message: `"${id}" is destructive and needs the user's confirmation. Ask the user to run it from the ⋮ menu.`,
    };
  }

  const invalid = validateArguments(id, definition, options.args);
  if (invalid) {
    return {
      ok: false,
      commandId: id,
      reason: "invalid-arguments",
      message: invalid,
    };
  }

  let undo = command.undo ? () => command.undo?.(options.args) : undefined;
  try {
    const outcome = command.run(options.args);
    if (typeof outcome === "function") {
      undo = outcome;
    } else if (outcome instanceof Promise) {
      void outcome.catch((error: unknown) => {
        console.warn(`[conversation-command] "${id}" failed:`, error);
      });
    }
  } catch (error) {
    return {
      ok: false,
      commandId: id,
      reason: "failed",
      message: error instanceof Error ? error.message : String(error),
    };
  }

  logRun(commandId, definition, options, undo);
  return { ok: true, commandId };
}

/** Boolean wrapper for agent-side call sites: defaults to the agent's
 * narrower permission set. */
export function runConversationCommand(
  id: string,
  options?: ConversationCommandRunOptions,
): boolean {
  return executeConversationCommand(id, {
    ...options,
    source: options?.source ?? "agent",
  }).ok;
}

export function isConversationCommandAvailable(id: string): boolean {
  const definition = getConversationCommandDefinition(id);
  const command = registry.get(id as ConversationCommandId);
  if (!definition || !command) return false;
  return command.agentInvocable ?? definition.agentInvocable;
}

/**
 * Undo the newest command that registered an undo handler. Returns the undone
 * command id, or `null` when nothing in the log can be reverted.
 */
export async function undoLastConversationCommand(): Promise<string | null> {
  const { entries, remove } = useConversationCommandLogStore.getState();
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    const undo = undoByEntryId.get(entry.id);
    if (!undo) continue;
    undoByEntryId.delete(entry.id);
    remove(entry.id);
    await undo();
    return entry.commandId;
  }
  return null;
}

/** Test-only: drop registrations and undo handlers between cases. */
export function __resetConversationCommandsForTests() {
  registry.clear();
  undoByEntryId.clear();
}
