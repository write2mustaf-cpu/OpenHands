import { AgentClient } from "./agent-client.mjs";
import { AuthManager } from "./auth.mjs";
import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_TELEGRAM_API_BASE,
} from "./constants.mjs";
import { TelegramBotEngine } from "./engine.mjs";
import { createControlServer, createEventHub } from "./http-api.mjs";
import { createLogger } from "./redact.mjs";
import { TelegramApi } from "./telegram-api.mjs";
import { TelegramStore } from "./store.mjs";
import { TaskRunner } from "./task-runner.mjs";

/**
 * Compose the Telegram sidecar. Exported so tests can point every dependency at
 * local fake servers and a temporary state directory.
 */
export async function startTelegramService({
  port = DEFAULT_PORT,
  host = DEFAULT_HOST,
  stateDir,
  agentServerUrl,
  sessionApiKey = "",
  secretKey = null,
  defaultWorkspace = "",
  appUrl = "",
  apiBaseUrl = DEFAULT_TELEGRAM_API_BASE,
  fetchImpl = globalThis.fetch,
  logger = null,
  logLevel = "info",
  pollIntervalMs = 2000,
  cardRefreshMs = 4000,
} = {}) {
  if (!stateDir) throw new Error("stateDir is required");
  if (!agentServerUrl) throw new Error("agentServerUrl is required");

  const hub = createEventHub();
  const log =
    logger ??
    createLogger({
      level: logLevel,
      onLine: () => hub.emit(),
      secrets: [sessionApiKey],
    });

  const store = new TelegramStore({ stateDir, secretKey, logger: log });
  await store.load();
  if (defaultWorkspace && !store.getConfig().defaultWorkspace) {
    await store.updateConfig({ defaultWorkspace });
  }

  const api = new TelegramApi({
    token: store.getToken(),
    baseUrl: apiBaseUrl,
    fetchImpl,
    logger: log,
  });
  const agent = new AgentClient({
    baseUrl: agentServerUrl,
    sessionApiKey,
    fetchImpl,
    logger: log,
  });
  const auth = new AuthManager({ store, logger: log });
  const runner = new TaskRunner({
    store,
    api,
    agent,
    logger: log,
    stateDir,
    appUrl,
    onUpdate: () => hub.emit(),
    pollIntervalMs,
    cardRefreshMs,
  });
  const engine = new TelegramBotEngine({
    store,
    api,
    agent,
    auth,
    runner,
    logger: log,
    stateDir,
    appUrl,
    apiBaseUrl,
    fetchImpl,
    onUpdate: () => hub.emit(),
  });
  const { server, connections } = createControlServer({
    engine,
    store,
    hub,
    sessionApiKey,
    logger: log,
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  await engine.start();
  log.info("telegram.service.started", {
    host,
    port,
    stateDir,
    configured: Boolean(store.getSafeConfig().hasToken),
  });

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    await engine.disconnect().catch(() => {});
    runner.stop();
    const serverClosed = new Promise((resolve) => server.close(resolve));
    for (const socket of connections) socket.destroy();
    await serverClosed;
    log.info("telegram.service.stopped");
  }

  return {
    port,
    host,
    server,
    engine,
    store,
    runner,
    auth,
    logger: log,
    close,
  };
}
