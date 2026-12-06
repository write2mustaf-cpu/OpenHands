import {
  SETTINGS_RESULT_PREFIX,
  type SettingsToolActionName,
} from "#/constants/settings-tool";
import type { SettingsAction } from "#/types/agent-server/core/base/action";
import type { SettingsEngine } from "#/services/settings-engine";
import { postClientToolResult } from "./client-tool-result";

export interface SettingsToolResult {
  status:
    | "listed"
    | "value"
    | "updated"
    | "unchanged"
    | "reset"
    | "reverted"
    | "history"
    | "confirmation-required"
    | "unknown-key"
    | "invalid-value"
    | "nothing-to-undo";
  message: string;
  [key: string]: unknown;
}

function describeValue(value: unknown): string {
  return value === null ? "null" : String(value);
}

/** Run one `settings` tool call against the live engine. */
export async function executeSettingsTool(
  engine: SettingsEngine,
  action: SettingsToolActionName,
  input: { key?: string; value?: unknown; confirm?: boolean } = {},
): Promise<SettingsToolResult> {
  switch (action) {
    case "list_settings":
      return {
        status: "listed",
        message: `${engine.list().length} settings available.`,
        settings: engine.list().map(({ definition, value }) => ({
          key: definition.key,
          value,
          group: definition.group,
          kind: definition.kind,
          allowed: definition.values ?? null,
          default: definition.defaultValue,
          sensitive: definition.sensitive === true,
          label: definition.label,
          description: definition.description,
        })),
      };
    case "get_setting": {
      if (!input.key) {
        return { status: "unknown-key", message: "A key is required." };
      }
      const value = engine.get(input.key);
      if (value === undefined) {
        return {
          status: "unknown-key",
          message: `Unknown setting "${input.key}". Call list_settings for valid keys.`,
        };
      }
      return {
        status: "value",
        key: input.key,
        value,
        message: `${input.key} is ${describeValue(value)}.`,
      };
    }
    case "set_setting": {
      if (!input.key) {
        return { status: "unknown-key", message: "A key is required." };
      }
      const outcome = await engine.set(input.key, input.value, {
        confirm: input.confirm === true,
      });
      switch (outcome.status) {
        case "updated":
          return {
            status: "updated",
            key: input.key,
            value: outcome.change.to,
            message: `${input.key} set to ${describeValue(outcome.change.to)}.`,
          };
        case "unchanged":
          return {
            status: "unchanged",
            key: input.key,
            message: `${input.key} already had that value.`,
          };
        case "confirmation-required":
          return {
            status: "confirmation-required",
            key: input.key,
            message: `${input.key} is sensitive. Ask the user to confirm this change in the conversation, then call set_setting again with confirm: true.`,
          };
        case "invalid-value":
          return {
            status: "invalid-value",
            key: input.key,
            expected: outcome.expected,
            message: `${input.key} expects ${outcome.expected}.`,
          };
        default:
          return {
            status: "unknown-key",
            message: `Unknown setting "${input.key}". Call list_settings for valid keys.`,
          };
      }
    }
    case "reset_setting": {
      const outcome = await engine.reset(input.key, {
        confirm: input.confirm === true,
      });
      if (outcome.status === "reset") {
        return {
          status: "reset",
          keys: outcome.changes.map((change) => change.key),
          message:
            outcome.changes.length === 0
              ? "Everything was already at its default."
              : `Reset: ${outcome.changes.map((change) => change.key).join(", ")}.`,
        };
      }
      if (outcome.status === "confirmation-required") {
        return {
          status: "confirmation-required",
          key: outcome.key,
          message: `${outcome.key} is sensitive. Ask the user to confirm, then call reset_setting again with confirm: true.`,
        };
      }
      return {
        status: "unknown-key",
        message: `Unknown setting "${outcome.key}".`,
      };
    }
    case "undo_setting": {
      const outcome = await engine.undo();
      return outcome.status === "reverted"
        ? {
            status: "reverted",
            key: outcome.change.key,
            value: outcome.change.from,
            message: `Reverted ${outcome.change.key} to ${describeValue(outcome.change.from)}.`,
          }
        : { status: "nothing-to-undo", message: "There is nothing to undo." };
    }
    case "history":
      return {
        status: "history",
        entries: engine.historyEntries(),
        message: `${engine.historyEntries().length} recent changes.`,
      };
    default:
      return {
        status: "unknown-key",
        message: `Unknown action. Use one of: list_settings, get_setting, set_setting, reset_setting, undo_setting, history.`,
      };
  }
}

/** Execute a `settings` tool call and hand the outcome back to the agent. */
export async function handleSettingsToolAction(
  action: SettingsAction,
  engine: SettingsEngine,
  conversationId: string | null,
): Promise<void> {
  const result = await executeSettingsTool(engine, action.action, {
    key: action.key,
    value: action.value,
    confirm: action.confirm,
  }).catch((error: unknown) => ({
    status: "unknown-key" as const,
    message: error instanceof Error ? error.message : String(error),
  }));

  if (!conversationId) return;
  await postClientToolResult(
    conversationId,
    SETTINGS_RESULT_PREFIX,
    result,
  ).catch((error) => {
    console.warn("[settings] Failed to report the result:", error);
  });
}
