/**
 * Shared constants for the Agent Canvas Telegram bot.
 *
 * The bot is a local sidecar: it long-polls Telegram, creates Agent Server
 * conversations for authorized users, and exposes a loopback-only control API
 * that the Canvas settings page consumes through the stack ingress.
 */

export const SERVICE_NAME = "openhands-agent-canvas-telegram";
export const SERVICE_VERSION = "1.0.0";

export const DEFAULT_PORT = 18002;
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_TELEGRAM_API_BASE = "https://api.telegram.org";

export const SUPPORT = {
  channel: "https://t.me/+SiOMr4JAU8thZDFk",
  group: "https://t.me/+ZXt8aHvs5ok2ZjM0",
  facebook: "https://www.facebook.com/share/1DuqpyXuTa/",
  shamCash: "963793dbb5e910b81683981b2c8fd9f6",
  email: "mwings740@gmail.com",
};

export const TASK_STATUS = {
  QUEUED: "queued",
  RUNNING: "running",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
  INTERRUPTED: "interrupted",
};

export const TASK_STATUSES = new Set(Object.values(TASK_STATUS));

export const ROLE = {
  ADMIN: "admin",
  USER: "user",
  NONE: "none",
};

export const DEFAULT_CONFIG = {
  version: 1,
  enabled: true,
  autoStart: true,
  openAccess: false,
  language: "auto",
  allowedUserIds: [],
  adminUserIds: [],
  defaultWorkspace: "",
  maxConcurrentTasks: 2,
  taskTimeoutMinutes: 30,
  createdAt: null,
  updatedAt: null,
  token: null,
  tokenUpdatedAt: null,
};

export const DEFAULT_STATE = {
  version: 1,
  offset: 0,
  tasks: {},
  sessions: {},
  pendingPromptChats: [],
  pairingCodes: {},
  audit: [],
  stats: {
    commands: 0,
    tasksCreated: 0,
    tasksCompleted: 0,
    tasksFailed: 0,
  },
};

export const MAX_TELEGRAM_TEXT = 3900;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES_PER_TASK = 8;
export const MAX_AUDIT_ENTRIES = 250;
export const MAX_LOG_LINES = 250;

export const TOKEN_PATTERN = /^\d{5,}:[A-Za-z0-9_-]{30,}$/;

export const SKIP_WORKSPACE_DIRS = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  "coverage",
  ".next",
  ".cache",
  ".gradle",
  ".idea",
  ".vscode",
  "target",
  "vendor",
]);

export const AGENT_TOOL_DEFAULTS = [
  { name: "terminal", params: {} },
  { name: "file_editor", params: {} },
  { name: "task_tracker", params: {} },
];
