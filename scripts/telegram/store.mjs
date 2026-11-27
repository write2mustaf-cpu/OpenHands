import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import {
  DEFAULT_CONFIG,
  DEFAULT_STATE,
  MAX_AUDIT_ENTRIES,
  TASK_STATUS,
} from "./constants.mjs";

const CONFIG_FILE = "config.json";
const STATE_FILE = "state.json";
const SECRET_FILE = "secret.key";

function normalizeIds(value) {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\s,;]+/)
      : [];
  const ids = raw
    .map((entry) => Number.parseInt(String(entry).trim(), 10))
    .filter((entry) => Number.isSafeInteger(entry) && entry > 0);
  return [...new Set(ids)].sort((a, b) => a - b);
}

function normalizeChatIds(value) {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\s,;]+/)
      : [];
  return [
    ...new Set(
      raw
        .map((entry) => String(entry).trim())
        .filter((entry) => /^-?\d+$/.test(entry)),
    ),
  ];
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return structuredClone(fallback);
  }
}

async function writeJsonAtomic(file, value, mode = 0o600) {
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode });
  try {
    await rename(temp, file);
  } catch {
    // Windows can refuse a rename over an existing file while another reader
    // holds it. Copying is not atomic, but the temporary file is complete and
    // the window is tiny; the next save repairs any partial state.
    await copyFile(temp, file);
    await unlink(temp).catch(() => {});
  }
  await chmod(file, mode).catch(() => {});
}

function keyFromSecret(secret) {
  return createHash("sha256").update(secret).digest();
}

function encryptToken(token, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    v: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

function decryptToken(payload, key) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(payload.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.data, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/**
 * Durable, encrypted storage for the bot. The Telegram token never leaves this
 * module in plaintext except to the Telegram API client; the control API only
 * ever sees `hasToken`.
 */
export class TelegramStore {
  constructor({ stateDir, secretKey = null, logger = null }) {
    this.stateDir = stateDir;
    this.secretKey = secretKey;
    this.logger = logger;
    this.configPath = join(stateDir, CONFIG_FILE);
    this.statePath = join(stateDir, STATE_FILE);
    this.secretPath = join(stateDir, SECRET_FILE);
    this.config = structuredClone(DEFAULT_CONFIG);
    this.state = structuredClone(DEFAULT_STATE);
    this.key = null;
    this._writeChain = Promise.resolve();
  }

  async load() {
    await mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    this.key = await this.loadKey();
    const rawConfig = await readJson(this.configPath, DEFAULT_CONFIG);
    const rawState = await readJson(this.statePath, DEFAULT_STATE);
    this.config = this.normalizeConfig(rawConfig);
    this.state = this.normalizeState(rawState);
    return this;
  }

  async loadKey() {
    if (this.secretKey) return keyFromSecret(this.secretKey);
    try {
      const existing = await readFile(this.secretPath);
      if (existing.length === 32) return existing;
      this.logger?.warn("telegram.secret-key.invalid", {
        bytes: existing.length,
      });
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    const key = randomBytes(32);
    await writeFile(this.secretPath, key, { mode: 0o600 });
    await chmod(this.secretPath, 0o600).catch(() => {});
    return key;
  }

  normalizeConfig(raw) {
    const merged = { ...DEFAULT_CONFIG, ...(raw ?? {}) };
    return {
      ...merged,
      enabled: merged.enabled !== false,
      autoStart: merged.autoStart !== false,
      openAccess: merged.openAccess === true,
      language: ["auto", "ar", "en"].includes(merged.language)
        ? merged.language
        : "auto",
      allowedUserIds: normalizeIds(merged.allowedUserIds),
      adminUserIds: normalizeIds(merged.adminUserIds),
      defaultWorkspace:
        typeof merged.defaultWorkspace === "string"
          ? merged.defaultWorkspace.trim()
          : "",
      maxConcurrentTasks: clampNumber(
        merged.maxConcurrentTasks,
        1,
        5,
        DEFAULT_CONFIG.maxConcurrentTasks,
      ),
      taskTimeoutMinutes: clampNumber(
        merged.taskTimeoutMinutes,
        5,
        240,
        DEFAULT_CONFIG.taskTimeoutMinutes,
      ),
      token: merged.token && typeof merged.token === "object" ? merged.token : null,
      tokenUpdatedAt:
        typeof merged.tokenUpdatedAt === "string" ? merged.tokenUpdatedAt : null,
    };
  }

  normalizeState(raw) {
    const merged = { ...DEFAULT_STATE, ...(raw ?? {}) };
    return {
      ...merged,
      offset: Number.isFinite(merged.offset) ? merged.offset : 0,
      tasks:
        merged.tasks && typeof merged.tasks === "object" ? merged.tasks : {},
      sessions:
        merged.sessions && typeof merged.sessions === "object"
          ? merged.sessions
          : {},
      pendingPromptChats: normalizeChatIds(merged.pendingPromptChats),
      pairingCodes:
        merged.pairingCodes && typeof merged.pairingCodes === "object"
          ? merged.pairingCodes
          : {},
      audit: Array.isArray(merged.audit) ? merged.audit.slice(-MAX_AUDIT_ENTRIES) : [],
      stats: { ...DEFAULT_STATE.stats, ...(merged.stats ?? {}) },
    };
  }

  getConfig() {
    return this.config;
  }

  getSafeConfig() {
    const { token, ...rest } = this.config;
    return { ...rest, hasToken: Boolean(token) };
  }

  getToken() {
    if (!this.config.token) return null;
    try {
      return decryptToken(this.config.token, this.key);
    } catch (error) {
      this.logger?.error("telegram.token.decrypt-failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async setToken(token) {
    this.config.token = encryptToken(token, this.key);
    this.config.tokenUpdatedAt = new Date().toISOString();
    await this.saveConfig();
  }

  async clearToken() {
    this.config.token = null;
    this.config.tokenUpdatedAt = null;
    await this.saveConfig();
  }

  async updateConfig(patch = {}) {
    const allowed = [
      "enabled",
      "autoStart",
      "openAccess",
      "language",
      "allowedUserIds",
      "adminUserIds",
      "defaultWorkspace",
      "maxConcurrentTasks",
      "taskTimeoutMinutes",
    ];
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        this.config[key] = patch[key];
      }
    }
    this.config = this.normalizeConfig(this.config);
    this.config.updatedAt = new Date().toISOString();
    await this.saveConfig();
    return this.getSafeConfig();
  }

  async setEnabled(enabled) {
    this.config.enabled = Boolean(enabled);
    this.config.updatedAt = new Date().toISOString();
    await this.saveConfig();
  }

  async saveConfig() {
    const snapshot = structuredClone(this.config);
    this._writeChain = this._writeChain.then(
      () => writeJsonAtomic(this.configPath, snapshot),
      () => writeJsonAtomic(this.configPath, snapshot),
    );
    return this._writeChain;
  }

  async saveState() {
    const snapshot = structuredClone(this.state);
    this._writeChain = this._writeChain.then(
      () => writeJsonAtomic(this.statePath, snapshot),
      () => writeJsonAtomic(this.statePath, snapshot),
    );
    return this._writeChain;
  }

  getOffset() {
    return this.state.offset;
  }

  async setOffset(offset) {
    this.state.offset = offset;
    await this.saveState();
  }

  getTask(id) {
    return this.state.tasks[id] ?? null;
  }

  listTasks(limit = 20) {
    return Object.values(this.state.tasks)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, limit);
  }

  async putTask(task) {
    this.state.tasks[task.id] = task;
    await this.saveState();
    return task;
  }

  async updateTask(id, patch) {
    const current = this.state.tasks[id];
    if (!current) return null;
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    this.state.tasks[id] = next;
    await this.saveState();
    return next;
  }

  async removeTask(id) {
    delete this.state.tasks[id];
    await this.saveState();
  }

  async pruneTasks(limit = 100) {
    const tasks = Object.values(this.state.tasks).sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt)),
    );
    const keep = new Set(tasks.slice(0, limit).map((task) => task.id));
    let changed = false;
    for (const task of tasks) {
      if (
        keep.has(task.id) ||
        task.status === TASK_STATUS.RUNNING ||
        task.status === TASK_STATUS.QUEUED
      ) {
        continue;
      }
      delete this.state.tasks[task.id];
      changed = true;
    }
    if (changed) await this.saveState();
  }

  getSession(chatId) {
    return this.state.sessions[String(chatId)] ?? null;
  }

  async setSession(chatId, session) {
    this.state.sessions[String(chatId)] = session;
    await this.saveState();
  }

  async clearSession(chatId) {
    delete this.state.sessions[String(chatId)];
    await this.saveState();
  }

  isPendingPrompt(chatId) {
    return this.state.pendingPromptChats.includes(String(chatId));
  }

  async setPendingPrompt(chatId, pending) {
    const id = String(chatId);
    const set = new Set(this.state.pendingPromptChats);
    if (pending) set.add(id);
    else set.delete(id);
    this.state.pendingPromptChats = [...set];
    await this.saveState();
  }

  async putPairingCode(code, payload) {
    this.state.pairingCodes[code] = payload;
    await this.saveState();
  }

  getPairingCode(code) {
    return this.state.pairingCodes[code] ?? null;
  }

  async deletePairingCode(code) {
    delete this.state.pairingCodes[code];
    await this.saveState();
  }

  async addAudit({ type, userId = null, detail = "" }) {
    this.state.audit.push({
      at: new Date().toISOString(),
      type,
      userId,
      detail: String(detail).slice(0, 500),
    });
    if (this.state.audit.length > MAX_AUDIT_ENTRIES) {
      this.state.audit.splice(0, this.state.audit.length - MAX_AUDIT_ENTRIES);
    }
    await this.saveState();
  }

  getAudit(limit = 50) {
    return this.state.audit.slice(-limit).reverse();
  }

  async incrementStat(name) {
    this.state.stats[name] = (this.state.stats[name] ?? 0) + 1;
    await this.saveState();
  }

  getStats() {
    return { ...this.state.stats };
  }
}
