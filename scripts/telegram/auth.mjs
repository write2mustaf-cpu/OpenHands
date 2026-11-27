import { randomInt } from "node:crypto";

import { ROLE } from "./constants.mjs";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalizeTelegramId(value) {
  const id = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Authorization, pairing, and rate limiting for the Telegram bot.
 *
 * Admins are always allowed. `openAccess` turns every Telegram user into a
 * regular user, but never an admin. A pairing code is the bootstrap path: the
 * Canvas UI mints one, and the user redeems it from Telegram with /pair.
 */
export class AuthManager {
  constructor({ store, logger = null, now = () => Date.now() }) {
    this.store = store;
    this.logger = logger;
    this.now = now;
    this.rateBuckets = new Map();
  }

  get config() {
    return this.store.getConfig();
  }

  roleFor(userId) {
    const id = normalizeTelegramId(userId);
    if (!id) return ROLE.NONE;
    if (this.config.adminUserIds.includes(id)) return ROLE.ADMIN;
    if (this.config.openAccess) return ROLE.USER;
    if (this.config.allowedUserIds.includes(id)) return ROLE.USER;
    return ROLE.NONE;
  }

  isAdmin(userId) {
    return this.roleFor(userId) === ROLE.ADMIN;
  }

  isAllowed(userId) {
    return this.roleFor(userId) !== ROLE.NONE;
  }

  async addUser(userId) {
    const id = normalizeTelegramId(userId);
    if (!id) throw new Error("Invalid Telegram user id");
    const allowed = new Set(this.config.allowedUserIds);
    allowed.add(id);
    await this.store.updateConfig({ allowedUserIds: [...allowed] });
    return id;
  }

  async removeUser(userId) {
    const id = normalizeTelegramId(userId);
    if (!id) throw new Error("Invalid Telegram user id");
    await this.store.updateConfig({
      allowedUserIds: this.config.allowedUserIds.filter((entry) => entry !== id),
      adminUserIds: this.config.adminUserIds.filter((entry) => entry !== id),
    });
    return id;
  }

  async addAdmin(userId) {
    const id = normalizeTelegramId(userId);
    if (!id) throw new Error("Invalid Telegram user id");
    const admins = new Set(this.config.adminUserIds);
    admins.add(id);
    const allowed = new Set(this.config.allowedUserIds);
    allowed.add(id);
    await this.store.updateConfig({
      adminUserIds: [...admins],
      allowedUserIds: [...allowed],
    });
    return id;
  }

  async removeAdmin(userId) {
    const id = normalizeTelegramId(userId);
    if (!id) throw new Error("Invalid Telegram user id");
    await this.store.updateConfig({
      adminUserIds: this.config.adminUserIds.filter((entry) => entry !== id),
    });
    return id;
  }

  async createPairingCode({ role = ROLE.USER, ttlMinutes = 10, createdBy = null } = {}) {
    const normalizedRole = role === ROLE.ADMIN ? ROLE.ADMIN : ROLE.USER;
    const ttl = Math.min(60, Math.max(1, Number(ttlMinutes) || 10));
    let code = "";
    for (let attempt = 0; attempt < 20; attempt += 1) {
      code = Array.from({ length: 6 }, () =>
        CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)],
      ).join("");
      if (!this.store.getPairingCode(code)) break;
      code = "";
    }
    if (!code) throw new Error("Could not allocate a pairing code");
    const expiresAt = new Date(this.now() + ttl * 60_000).toISOString();
    await this.store.putPairingCode(code, {
      role: normalizedRole,
      expiresAt,
      createdAt: new Date(this.now()).toISOString(),
      createdBy,
    });
    this.prunePairingCodes();
    return { code, role: normalizedRole, expiresAt };
  }

  prunePairingCodes() {
    const state = this.store.state;
    const now = this.now();
    for (const [code, payload] of Object.entries(state.pairingCodes)) {
      if (!payload?.expiresAt || Date.parse(payload.expiresAt) <= now) {
        delete state.pairingCodes[code];
      }
    }
  }

  async redeemPairingCode(code, userId) {
    const id = normalizeTelegramId(userId);
    if (!id) return null;
    const normalized = String(code ?? "").trim().toUpperCase();
    const payload = this.store.getPairingCode(normalized);
    if (!payload) return null;
    if (!payload.expiresAt || Date.parse(payload.expiresAt) <= this.now()) {
      await this.store.deletePairingCode(normalized);
      return null;
    }
    if (payload.role === ROLE.ADMIN) await this.addAdmin(id);
    else await this.addUser(id);
    await this.store.deletePairingCode(normalized);
    this.logger?.info("telegram.auth.paired", { userId: id, role: payload.role });
    return payload.role === ROLE.ADMIN ? ROLE.ADMIN : ROLE.USER;
  }

  /**
   * Sliding-window limiter. Returns `{allowed, retryAfter}`; the caller answers
   * with a friendly message instead of silently dropping the request.
   */
  checkRateLimit(userId, action, { limit = 10, windowMs = 60_000 } = {}) {
    const key = `${userId}:${action}`;
    const now = this.now();
    const timestamps = (this.rateBuckets.get(key) ?? []).filter(
      (timestamp) => now - timestamp < windowMs,
    );
    if (timestamps.length >= limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil((windowMs - (now - timestamps[0])) / 1000),
      );
      this.rateBuckets.set(key, timestamps);
      return { allowed: false, retryAfter };
    }
    timestamps.push(now);
    this.rateBuckets.set(key, timestamps);
    if (this.rateBuckets.size > 2000) {
      for (const [bucket, values] of this.rateBuckets) {
        if (values.every((timestamp) => now - timestamp > windowMs)) {
          this.rateBuckets.delete(bucket);
        }
      }
    }
    return { allowed: true, retryAfter: 0 };
  }

  getAccessSummary() {
    return {
      admins: [...this.config.adminUserIds],
      allowed: [...this.config.allowedUserIds],
      openAccess: this.config.openAccess,
    };
  }
}

export { normalizeTelegramId };
