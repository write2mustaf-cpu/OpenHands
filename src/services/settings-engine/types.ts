/** A value the settings engine can read, write and show in a command. */
export type SettingValue = string | number | boolean | null;

export type SettingGroup =
  | "appearance"
  | "editor"
  | "ai"
  | "repositories"
  | "build"
  | "security"
  | "backup"
  | "notifications"
  | "shortcuts"
  | "conversation"
  | "agent";

/** Where a setting lives: on this device, or on the Agent Server. */
export type SettingStorage = "client" | "server";

export type SettingKind = "string" | "number" | "boolean" | "enum";

export interface SettingDefinition {
  key: string;
  group: SettingGroup;
  /** Human-readable name and one-line explanation shown by the tools. */
  label: string;
  description: string;
  /** Defaults to `server` for definitions written before the catalog grew. */
  storage?: SettingStorage;
  kind: SettingKind;
  defaultValue: SettingValue;
  /** Allowed values for `kind: "enum"`. */
  values?: readonly string[];
  /**
   * Sensitive settings change security or destructive behaviour, so `set` and
   * `reset` require an explicit confirmation flag.
   */
  sensitive?: boolean;
}

export interface SettingsEngineAdapter {
  read(): Record<string, unknown>;
  write(key: string, value: SettingValue): Promise<void> | void;
}

export interface SettingsChange {
  key: string;
  from: SettingValue;
  to: SettingValue;
  at: number;
}

export type SetOutcome =
  | { status: "updated"; change: SettingsChange }
  | { status: "unchanged"; key: string }
  | { status: "confirmation-required"; key: string }
  | { status: "unknown-key"; key: string }
  | { status: "invalid-value"; key: string; expected: string };

export type ResetOutcome =
  | { status: "reset"; changes: SettingsChange[] }
  | { status: "confirmation-required"; key?: string }
  | { status: "unknown-key"; key: string };

export type UndoOutcome =
  | { status: "reverted"; change: SettingsChange }
  | { status: "nothing-to-undo" };

export interface SettingSnapshot {
  definition: SettingDefinition;
  value: SettingValue;
}
