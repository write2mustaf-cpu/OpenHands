export type TelegramConnectionStatus =
  "connected" | "connecting" | "disconnected" | "error";

export type TelegramTaskStatus =
  "queued" | "running" | "completed" | "failed" | "cancelled" | "interrupted";

export interface TelegramBotInfo {
  id: number;
  username: string;
  firstName: string;
  canJoinGroups: boolean;
}

export interface TelegramConfig {
  enabled: boolean;
  autoStart: boolean;
  openAccess: boolean;
  language: "auto" | "ar" | "en";
  allowedUserIds: number[];
  adminUserIds: number[];
  defaultWorkspace: string;
  maxConcurrentTasks: number;
  taskTimeoutMinutes: number;
  hasToken: boolean;
  tokenUpdatedAt: string | null;
}

export interface TelegramTask {
  id: string;
  shortId: string;
  userId: number;
  username: string;
  chatId: number;
  prompt: string;
  status: TelegramTaskStatus;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  conversationId: string | null;
  workspace?: string;
  lastAction: string;
  error: string | null;
  files: string[];
  queuePosition: number | null;
  lang: "ar" | "en";
  statusLabel: string;
}

export interface TelegramLogEntry {
  timestamp: string;
  level: "debug" | "info" | "warn" | "error";
  message: string;
}

export interface TelegramSupport {
  channel: string;
  group: string;
  facebook: string;
  shamCash: string;
  email: string;
}

export interface TelegramAccess {
  admins: number[];
  allowed: number[];
  openAccess: boolean;
}

export interface TelegramStats {
  commands: number;
  tasksCreated: number;
  tasksCompleted: number;
  tasksFailed: number;
  activeTasks: number;
  queuedTasks: number;
  users: number | null;
}

export interface TelegramState {
  configured: boolean;
  enabled: boolean;
  connection: TelegramConnectionStatus;
  bot: TelegramBotInfo | null;
  botLink: string | null;
  lastError: string | null;
  startedAt: string | null;
  uptimeSeconds: number;
  config: TelegramConfig;
  access: TelegramAccess;
  stats: TelegramStats;
  tasks: TelegramTask[];
  logs: TelegramLogEntry[];
  support: TelegramSupport;
  serverTime: string;
}

export interface TelegramPairingCode {
  ok: true;
  code: string;
  role: "user" | "admin";
  expiresAt: string;
}

export interface TelegramTestResult {
  ok: true;
  bot: TelegramBotInfo;
}

export interface TelegramStreamTicket {
  ticket: string;
  expiresAt: string;
  path: string;
}

export interface TelegramConfigPatch {
  enabled?: boolean;
  autoStart?: boolean;
  openAccess?: boolean;
  language?: "auto" | "ar" | "en";
  allowedUserIds?: number[];
  adminUserIds?: number[];
  defaultWorkspace?: string;
  maxConcurrentTasks?: number;
  taskTimeoutMinutes?: number;
}
