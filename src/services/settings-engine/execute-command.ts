import { SettingsEngine } from "./settings-engine";
import type { SettingValue, SettingsChange, SettingSnapshot } from "./types";
import type { SettingsCommand } from "#/utils/settings-command";

export type SettingsCommandResult =
  | { status: "listed"; entries: SettingSnapshot[] }
  | { status: "value"; key: string; value: SettingValue | undefined }
  | { status: "updated"; key: string; value: SettingValue }
  | { status: "unchanged"; key: string; value: SettingValue }
  | { status: "reset"; keys: string[] }
  | { status: "confirmation-required"; key?: string }
  | { status: "unknown-key"; key: string }
  | { status: "invalid-value"; key: string; expected: string }
  | { status: "reverted"; key: string; value: SettingValue }
  | { status: "history"; entries: SettingsChange[] }
  | { status: "nothing-to-undo" }
  | { status: "help" };

/** Runs a parsed settings command against the engine without rendering. */
export async function executeSettingsCommand(
  engine: SettingsEngine,
  command: SettingsCommand,
): Promise<SettingsCommandResult> {
  switch (command.action) {
    case "list":
      return { status: "listed", entries: engine.list() };
    case "get":
      return {
        status: "value",
        key: command.key,
        value: engine.get(command.key),
      };
    case "set": {
      const outcome = await engine.set(command.key, command.value, {
        confirm: command.confirm,
      });
      switch (outcome.status) {
        case "updated":
          return {
            status: "updated",
            key: command.key,
            value: outcome.change.to,
          };
        case "unchanged":
          return {
            status: "unchanged",
            key: command.key,
            value: engine.get(command.key) ?? null,
          };
        case "confirmation-required":
          return { status: "confirmation-required", key: command.key };
        case "invalid-value":
          return {
            status: "invalid-value",
            key: command.key,
            expected: outcome.expected,
          };
        default:
          return { status: "unknown-key", key: command.key };
      }
    }
    case "reset": {
      const outcome = await engine.reset(command.key, {
        confirm: command.confirm,
      });
      switch (outcome.status) {
        case "reset":
          return {
            status: "reset",
            keys: outcome.changes.map((change) => change.key),
          };
        case "confirmation-required":
          return { status: "confirmation-required", key: outcome.key };
        default:
          return { status: "unknown-key", key: outcome.key };
      }
    }
    case "undo": {
      const outcome = await engine.undo();
      return outcome.status === "reverted"
        ? {
            status: "reverted",
            key: outcome.change.key,
            value: outcome.change.from,
          }
        : { status: "nothing-to-undo" };
    }
    case "history":
      return { status: "history", entries: engine.historyEntries() };
    default:
      return { status: "help" };
  }
}
