import { MAX_LOG_LINES } from "./constants.mjs";

const TOKEN_PATTERN = /\b\d{5,}:[A-Za-z0-9_-]{30,}\b/g;
const HEADER_PATTERN =
  /(x-session-api-key\s*[:=]\s*)[^\s"',}]+/gi;
const JSON_SECRET_PATTERN =
  /("(?:api_key|token|password|secret|storePassword|keyPassword)"\s*:\s*")[^"]*(")/gi;

/**
 * Remove credentials from a string before it reaches a log file, the control
 * API, or a Telegram message. The caller passes the live token and session key
 * so exact values are removed even when they do not match a known shape.
 */
export function redactSecrets(value, secrets = []) {
  let text = typeof value === "string" ? value : String(value ?? "");
  for (const secret of secrets) {
    if (typeof secret !== "string" || secret.length < 6) continue;
    text = text.split(secret).join("[redacted]");
  }
  return text
    .replace(TOKEN_PATTERN, "[redacted-token]")
    .replace(HEADER_PATTERN, "$1[redacted]")
    .replace(JSON_SECRET_PATTERN, "$1[redacted]$2");
}

const LEVEL_WEIGHT = { debug: 10, info: 20, warn: 30, error: 40 };

/**
 * Small structured logger with a bounded in-memory ring buffer. The settings
 * page reads the buffer through `GET /api/telegram/logs`, so it doubles as the
 * live activity feed without a separate logging dependency.
 */
export function createLogger({
  level = "info",
  maxLines = MAX_LOG_LINES,
  onLine = null,
  secrets = [],
  now = () => new Date(),
} = {}) {
  const lines = [];
  let currentSecrets = [...secrets];

  function emit(entryLevel, message, meta) {
    if (LEVEL_WEIGHT[entryLevel] < LEVEL_WEIGHT[level]) return;
    const timestamp = now().toISOString();
    const suffix = meta && Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
    const line = {
      timestamp,
      level: entryLevel,
      message: redactSecrets(`${message}${suffix}`, currentSecrets),
    };
    lines.push(line);
    if (lines.length > maxLines) lines.splice(0, lines.length - maxLines);
    try {
      onLine?.(line);
    } catch {
      // A listener must never break the bot.
    }
  }

  return {
    debug: (message, meta) => emit("debug", message, meta),
    info: (message, meta) => emit("info", message, meta),
    warn: (message, meta) => emit("warn", message, meta),
    error: (message, meta) => emit("error", message, meta),
    getLines: () => lines.slice(),
    clear: () => {
      lines.length = 0;
    },
    addSecrets(values) {
      for (const value of values) {
        if (typeof value === "string" && value.length >= 6 && !currentSecrets.includes(value)) {
          currentSecrets.push(value);
        }
      }
    },
    getLevel: () => level,
  };
}
