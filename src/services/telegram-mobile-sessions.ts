const SESSIONS_KEY = "openhands.telegram.mobile.sessions";

export interface TelegramPendingEcho {
  text: string;
  at: number;
}

export interface TelegramMobileSession {
  conversationId: string;
  title: string | null;
  lastTimestamp: string | null;
  seenIds: string[];
  pendingEchoes: TelegramPendingEcho[];
  lastList: string[];
  verbose: boolean;
  /** Last prompt sent from Telegram, used by /retry. */
  lastPrompt?: string | null;
}

export type TelegramMobileSessions = Record<string, TelegramMobileSession>;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function normalizeSession(value: unknown): TelegramMobileSession | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.conversationId !== "string" || !raw.conversationId) {
    return null;
  }
  return {
    conversationId: raw.conversationId,
    title: typeof raw.title === "string" ? raw.title : null,
    lastTimestamp:
      typeof raw.lastTimestamp === "string" ? raw.lastTimestamp : null,
    seenIds: Array.isArray(raw.seenIds)
      ? raw.seenIds.filter((id): id is string => typeof id === "string")
      : [],
    pendingEchoes: Array.isArray(raw.pendingEchoes)
      ? raw.pendingEchoes.flatMap((entry) => {
          if (!entry || typeof entry !== "object") return [];
          const echo = entry as Record<string, unknown>;
          return typeof echo.text === "string" && typeof echo.at === "number"
            ? [{ text: echo.text, at: echo.at }]
            : [];
        })
      : [],
    lastList: Array.isArray(raw.lastList)
      ? raw.lastList.filter((id): id is string => typeof id === "string")
      : [],
    verbose: raw.verbose === true,
    lastPrompt: typeof raw.lastPrompt === "string" ? raw.lastPrompt : null,
  };
}

export function loadSessions(): TelegramMobileSessions {
  const store = storage();
  if (!store) return {};
  try {
    const parsed: unknown = JSON.parse(store.getItem(SESSIONS_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).flatMap(
        ([chatId, value]) => {
          const session = normalizeSession(value);
          return session ? [[chatId, session]] : [];
        },
      ),
    );
  } catch {
    return {};
  }
}

function saveSessions(sessions: TelegramMobileSessions): void {
  try {
    storage()?.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Storage is best-effort; in-memory sessions still work for this run.
  }
}

export function getSession(chatId: number): TelegramMobileSession | null {
  return loadSessions()[String(chatId)] ?? null;
}

export function setSession(
  chatId: number,
  session: TelegramMobileSession,
): void {
  const sessions = loadSessions();
  sessions[String(chatId)] = session;
  saveSessions(sessions);
}

export function removeSession(chatId: number): void {
  const sessions = loadSessions();
  delete sessions[String(chatId)];
  saveSessions(sessions);
}

export function clearSessions(): void {
  saveSessions({});
}

export function listSessionChatIds(): number[] {
  return Object.keys(loadSessions())
    .map((chatId) => Number.parseInt(chatId, 10))
    .filter((chatId) => Number.isSafeInteger(chatId));
}
