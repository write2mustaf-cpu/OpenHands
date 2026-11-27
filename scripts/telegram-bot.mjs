#!/usr/bin/env node
/**
 * Telegram Bot sidecar for Agent Canvas.
 *
 * Started by scripts/dev-with-automation.mjs on port 18002 and routed through
 * the ingress at /api/telegram. It can also run standalone:
 *
 *   TELEGRAM_SESSION_API_KEY=... TELEGRAM_AGENT_SERVER_URL=http://127.0.0.1:18000 \
 *     node scripts/telegram-bot.mjs --port 18002
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_TELEGRAM_API_BASE,
} from "./telegram/constants.mjs";
import { startTelegramService } from "./telegram/service.mjs";

export function parseArgs(argv = process.argv.slice(2), env = process.env) {
  const options = {
    port: Number.parseInt(env.TELEGRAM_PORT ?? "", 10) || DEFAULT_PORT,
    host: env.TELEGRAM_HOST || DEFAULT_HOST,
    stateDir:
      env.TELEGRAM_STATE_DIR ||
      join(homedir(), ".openhands", "agent-canvas", "telegram"),
    agentServerUrl:
      env.TELEGRAM_AGENT_SERVER_URL || "http://127.0.0.1:18000",
    sessionApiKey:
      env.TELEGRAM_SESSION_API_KEY || env.SESSION_API_KEY || "",
    secretKey: env.TELEGRAM_SECRET_KEY || env.OH_SECRET_KEY || null,
    defaultWorkspace: env.TELEGRAM_DEFAULT_WORKSPACE || "",
    appUrl: env.TELEGRAM_APP_URL || "http://localhost:8000",
    apiBaseUrl: env.TELEGRAM_API_BASE_URL || DEFAULT_TELEGRAM_API_BASE,
    logLevel: env.TELEGRAM_LOG_LEVEL || env.LOG_LEVEL || "info",
  };

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = () => argv[++index];
    switch (flag) {
      case "-p":
      case "--port":
        options.port = Number.parseInt(value(), 10) || options.port;
        break;
      case "-H":
      case "--host":
        options.host = value();
        break;
      case "--state-dir":
        options.stateDir = value();
        break;
      case "--agent-server-url":
        options.agentServerUrl = value();
        break;
      case "--session-api-key":
        options.sessionApiKey = value();
        break;
      case "--secret-key":
        options.secretKey = value();
        break;
      case "--default-workspace":
        options.defaultWorkspace = value();
        break;
      case "--app-url":
        options.appUrl = value();
        break;
      case "--api-base-url":
        options.apiBaseUrl = value();
        break;
      case "--log-level":
        options.logLevel = value();
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown flag: ${flag}`);
    }
  }
  return options;
}

function showHelp() {
  process.stdout.write(`Agent Canvas Telegram Bot

Usage: node scripts/telegram-bot.mjs [options]

Options:
  -p, --port <port>                 Control API port (default ${DEFAULT_PORT})
  -H, --host <host>                 Bind host (default ${DEFAULT_HOST})
  --state-dir <path>                Encrypted config/state directory
  --agent-server-url <url>          Agent Server base URL
  --session-api-key <key>           Required X-Session-API-Key for control routes
  --secret-key <value>              Encrypt the bot token at rest
  --default-workspace <path>        Default task workspace
  --app-url <url>                   Canvas URL used in Telegram buttons
  --api-base-url <url>              Telegram API base (default ${DEFAULT_TELEGRAM_API_BASE})
  --log-level <level>               debug | info | warn | error
`);
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  try {
    const options = parseArgs();
    if (options.help) {
      showHelp();
      process.exit(0);
    }
    if (!options.sessionApiKey) {
      console.error(
        "TELEGRAM_SESSION_API_KEY (or SESSION_API_KEY) is required so local processes cannot control the bot.",
      );
      process.exit(1);
    }
    const service = await startTelegramService(options);
    const shutdown = async (signal) => {
      console.log(`[telegram] ${signal} received, shutting down...`);
      await service.close();
      process.exit(0);
    };
    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
    process.on("SIGHUP", () => void shutdown("SIGHUP"));
    console.log(
      `[telegram] control API on http://${options.host}:${options.port}/health`,
    );
  } catch (error) {
    console.error(
      `[telegram] failed to start: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
