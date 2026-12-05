export const SETTINGS_COMMAND = "/settings";

const SETTINGS_PREFIX = `${SETTINGS_COMMAND} `;
const CONFIRM_FLAG = "--confirm";

export type SettingsCommand =
  | { action: "list" }
  | { action: "get"; key: string }
  | { action: "set"; key: string; value: string; confirm: boolean }
  | { action: "reset"; key?: string; confirm: boolean }
  | { action: "undo" }
  | { action: "history" }
  | { action: "help" };

function stripQuotes(value: string): string {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }
  return value;
}

/**
 * Parses `/settings ...` text. Returns `null` for anything that is not a
 * settings command so the caller can pass the message to the agent.
 */
export function parseSettingsCommand(input: string): SettingsCommand | null {
  const trimmed = input.trim();
  if (trimmed !== SETTINGS_COMMAND && !trimmed.startsWith(SETTINGS_PREFIX)) {
    return null;
  }

  const rest = trimmed.slice(SETTINGS_COMMAND.length).trim();
  if (!rest) return { action: "list" };

  const [verb, ...args] = rest.split(/\s+/);
  switch (verb) {
    case "list":
      return { action: "list" };
    case "get":
      return args[0] ? { action: "get", key: args[0] } : { action: "help" };
    case "set": {
      if (args.length < 2) return { action: "help" };
      const confirm = args[args.length - 1] === CONFIRM_FLAG;
      const valueTokens = confirm ? args.slice(1, -1) : args.slice(1);
      return {
        action: "set",
        key: args[0],
        value: stripQuotes(valueTokens.join(" ")),
        confirm,
      };
    }
    case "reset": {
      const confirm = args.includes(CONFIRM_FLAG);
      const key = args.find((arg) => arg !== CONFIRM_FLAG);
      return { action: "reset", key, confirm };
    }
    case "undo":
      return { action: "undo" };
    case "history":
      return { action: "history" };
    default:
      return { action: "help" };
  }
}
