import { SETTING_DEFINITION_BY_KEY } from "./registry";
import type {
  ResetOutcome,
  SetOutcome,
  SettingDefinition,
  SettingSnapshot,
  SettingValue,
  SettingsChange,
  SettingsEngineAdapter,
  UndoOutcome,
} from "./types";

const HISTORY_STORAGE_KEY = "openhands-settings-engine-history";
const MAX_HISTORY_ENTRIES = 50;

type HistoryStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): HistoryStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isSettingValue(value: unknown): value is SettingValue {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

function isChange(value: unknown): value is SettingsChange {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<SettingsChange>;
  return (
    typeof entry.key === "string" &&
    isSettingValue(entry.from) &&
    isSettingValue(entry.to) &&
    typeof entry.at === "number" &&
    Number.isFinite(entry.at)
  );
}

function coerceBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && (value === 0 || value === 1)) {
    return value === 1;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "on", "yes"].includes(normalized)) return true;
    if (["false", "0", "off", "no"].includes(normalized)) return false;
  }
  return undefined;
}

function coerceNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "" || normalized === "null" || normalized === "none") {
      return null;
    }
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function describeExpectation(definition: SettingDefinition): string {
  switch (definition.kind) {
    case "boolean":
      return "true or false";
    case "number":
      return "a number or null";
    case "enum":
      return (definition.values ?? []).join(" | ");
    default:
      return "text";
  }
}

/**
 * Coerce a command-line or tool argument into the definition's value type.
 * Returns `undefined` when the raw value cannot be represented.
 */
export function coerceSettingValue(
  definition: SettingDefinition,
  raw: unknown,
): SettingValue | undefined {
  switch (definition.kind) {
    case "boolean":
      return coerceBoolean(raw);
    case "number":
      return coerceNumber(raw);
    case "enum": {
      if (typeof raw !== "string") return undefined;
      const match = (definition.values ?? []).find(
        (candidate) => candidate === raw.trim(),
      );
      return match;
    }
    default:
      if (raw === null) return null;
      if (typeof raw === "string") return raw;
      if (typeof raw === "number" || typeof raw === "boolean") {
        return String(raw);
      }
      return undefined;
  }
}

/**
 * Small, dependency-free settings layer used by the conversation command
 * surface and by the `/settings` text command.
 *
 * Every write is recorded in a bounded, persisted change log so `undo` can
 * revert the last change even after a reload. Sensitive definitions require an
 * explicit `confirm` flag.
 */
export class SettingsEngine {
  private history: SettingsChange[];

  constructor(
    private readonly adapter: SettingsEngineAdapter,
    private readonly options: {
      storage?: HistoryStorage | null;
      now?: () => number;
      definitions?: ReadonlyMap<string, SettingDefinition>;
    } = {},
  ) {
    this.history = this.loadHistory();
  }

  private get storage(): HistoryStorage | null {
    return this.options.storage === undefined
      ? browserStorage()
      : this.options.storage;
  }

  private get definitions(): ReadonlyMap<string, SettingDefinition> {
    return this.options.definitions ?? SETTING_DEFINITION_BY_KEY;
  }

  private now(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  private loadHistory(): SettingsChange[] {
    const storage = this.storage;
    if (!storage) return [];
    try {
      const raw = storage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isChange).slice(-MAX_HISTORY_ENTRIES);
    } catch {
      return [];
    }
  }

  private persistHistory(): void {
    const storage = this.storage;
    if (!storage) return;
    try {
      storage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(this.history.slice(-MAX_HISTORY_ENTRIES)),
      );
    } catch {
      // A full or blocked storage must not break settings writes.
    }
  }

  private currentValue(definition: SettingDefinition): SettingValue {
    const stored = this.adapter.read()[definition.key];
    const coerced = coerceSettingValue(definition, stored);
    return coerced === undefined ? definition.defaultValue : coerced;
  }

  list(): SettingSnapshot[] {
    return [...this.definitions.values()].map((definition) => ({
      definition,
      value: this.currentValue(definition),
    }));
  }

  get(key: string): SettingValue | undefined {
    const definition = this.definitions.get(key);
    return definition ? this.currentValue(definition) : undefined;
  }

  historyEntries(): SettingsChange[] {
    return [...this.history];
  }

  async set(
    key: string,
    raw: unknown,
    { confirm = false }: { confirm?: boolean } = {},
  ): Promise<SetOutcome> {
    const definition = this.definitions.get(key);
    if (!definition) return { status: "unknown-key", key };

    if (definition.sensitive && !confirm) {
      return { status: "confirmation-required", key };
    }

    const value = coerceSettingValue(definition, raw);
    if (value === undefined) {
      return {
        status: "invalid-value",
        key,
        expected: describeExpectation(definition),
      };
    }

    const from = this.currentValue(definition);
    if (from === value) return { status: "unchanged", key };

    await this.adapter.write(key, value);
    const change: SettingsChange = { key, from, to: value, at: this.now() };
    this.history = [...this.history, change].slice(-MAX_HISTORY_ENTRIES);
    this.persistHistory();
    return { status: "updated", change };
  }

  async reset(
    key?: string,
    { confirm = false }: { confirm?: boolean } = {},
  ): Promise<ResetOutcome> {
    const targets = key
      ? [this.definitions.get(key)].filter(
          (definition): definition is SettingDefinition =>
            definition !== undefined,
        )
      : [...this.definitions.values()];

    if (key && targets.length === 0) return { status: "unknown-key", key };

    if (!confirm) {
      const sensitive = targets.find(
        (definition) =>
          definition.sensitive &&
          this.currentValue(definition) !== definition.defaultValue,
      );
      if (sensitive) {
        return { status: "confirmation-required", key: sensitive.key };
      }
    }

    const changes: SettingsChange[] = [];
    for (const definition of targets) {
      const from = this.currentValue(definition);
      if (from === definition.defaultValue) continue;
      await this.adapter.write(definition.key, definition.defaultValue);
      changes.push({
        key: definition.key,
        from,
        to: definition.defaultValue,
        at: this.now(),
      });
    }

    if (changes.length > 0) {
      this.history = [...this.history, ...changes].slice(-MAX_HISTORY_ENTRIES);
      this.persistHistory();
    }
    return { status: "reset", changes };
  }

  async undo(): Promise<UndoOutcome> {
    const change = this.history[this.history.length - 1];
    if (!change) return { status: "nothing-to-undo" };

    const definition = this.definitions.get(change.key);
    if (!definition) {
      this.history = this.history.slice(0, -1);
      this.persistHistory();
      return { status: "nothing-to-undo" };
    }

    await this.adapter.write(change.key, change.from);
    this.history = this.history.slice(0, -1);
    this.persistHistory();
    return { status: "reverted", change };
  }
}
