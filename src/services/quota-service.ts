/**
 * Daily create/build quotas.
 *
 * A quota is charged only when the operation it guards actually starts:
 * opening pages, browsing settings, or editing a plan never touches the
 * counters. Callers reserve before an operation, commit after it is accepted,
 * and release when it fails, so a retry cannot charge twice and a failed
 * request returns its reservation.
 *
 * The counters live in two localStorage copies signed with an HMAC. The
 * signature catches hand-edited counters, and the second copy keeps the
 * counters when one entry is lost. This is a client-side guard: it stops
 * accidental resets and casual tampering, not a user who controls the whole
 * browser profile.
 */

import { randomUUID } from "#/utils/random-uuid";

const STORAGE_KEY = "openhands.quota.v2";
const BACKUP_KEY = "openhands.quota.v2.backup";
const HISTORY_KEY = "openhands.quota.history.v1";
const DEVICE_KEY = "openhands.quota.device.v1";
const STORAGE_PROBE_KEY = "openhands.quota.probe";
const SIGNING_SALT = "openhands-agent-canvas-quota-v2";
const DAY_MS = 24 * 60 * 60 * 1_000;
const RESERVATION_TTL_MS = 15 * 60 * 1_000;
const MAX_CHARGED_IDS = 100;
const MAX_HISTORY_ENTRIES = 20;
const REFRESH_INTERVAL_MS = 30_000;

export const QUOTA_LIMITS = {
  create: 10,
  build: 20,
} as const;

export type QuotaKind = keyof typeof QUOTA_LIMITS;

interface Reservation {
  id: string;
  at: number;
}

interface QuotaBucket {
  used: number;
  chargedIds: string[];
  reservations: Reservation[];
}

interface StoredQuota {
  version: 2;
  periodStartedAt: number;
  periodEndsAt: number;
  create: QuotaBucket;
  build: QuotaBucket;
  lastSeenAt: number;
  signature: string;
}

interface QuotaPayload {
  version: 2;
  periodStartedAt: number;
  periodEndsAt: number;
  create: QuotaBucket;
  build: QuotaBucket;
  lastSeenAt: number;
}

export interface QuotaBucketSnapshot {
  limit: number;
  used: number;
  reserved: number;
  remaining: number;
}

export type QuotaHistoryAction = "charged" | "released" | "reset";

export interface QuotaHistoryEntry {
  id: string;
  kind: QuotaKind | "all";
  action: QuotaHistoryAction;
  at: number;
}

export interface QuotaSnapshot {
  ready: boolean;
  create: QuotaBucketSnapshot;
  build: QuotaBucketSnapshot;
  periodStartedAt: number;
  periodEndsAt: number;
  history: QuotaHistoryEntry[];
  storageAvailable: boolean;
}

export interface QuotaReservationResult {
  ok: boolean;
  reason?: "exhausted" | "unavailable";
  duplicate?: boolean;
}

export interface QuotaCommitResult {
  charged: boolean;
  duplicate?: boolean;
  reason?: "exhausted" | "unavailable";
}

export class QuotaUnavailableError extends Error {
  readonly kind: QuotaKind;

  constructor(kind: QuotaKind, message?: string) {
    super(message ?? "Quota storage is unavailable in this browser.");
    this.name = "QuotaUnavailableError";
    this.kind = kind;
  }
}

export class QuotaExceededError extends Error {
  readonly kind: QuotaKind;

  constructor(kind: QuotaKind, message?: string) {
    super(
      message ??
        `Daily ${kind === "create" ? "creation" : "build"} limit reached (${QUOTA_LIMITS[kind]}).`,
    );
    this.name = "QuotaExceededError";
    this.kind = kind;
  }
}

const ENFORCED_BY_DEFAULT = import.meta.env.MODE !== "test";
let enforcementEnabled = ENFORCED_BY_DEFAULT;
let deviceId: string | null = null;
let signingKeyPromise: Promise<CryptoKey> | null = null;
let state: StoredQuota = createEmpty(Date.now());
let history: QuotaHistoryEntry[] = [];
let storageAvailable = true;
let periodAnchored = false;
let ready = false;
let snapshot: QuotaSnapshot = computeSnapshot(state);
let loadPromise: Promise<void> | null = null;
let mutationQueue: Promise<unknown> = Promise.resolve();
let refreshTimer: number | null = null;
let visibilityHandler: (() => void) | null = null;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function randomId(): string {
  return randomUUID();
}

function quotaStorageAvailable(): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(STORAGE_PROBE_KEY, "1");
    store.removeItem(STORAGE_PROBE_KEY);
    return true;
  } catch {
    return false;
  }
}

function getDeviceId(): string {
  if (deviceId) return deviceId;
  const store = storage();
  try {
    const stored = store?.getItem(DEVICE_KEY);
    if (stored) {
      deviceId = stored;
      return stored;
    }
    const created = randomId();
    store?.setItem(DEVICE_KEY, created);
    deviceId = created;
    return created;
  } catch {
    deviceId = randomId();
    return deviceId;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fallbackChecksum(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

async function sign(payload: string): Promise<string> {
  const fallback = `fallback:${fallbackChecksum(`${SIGNING_SALT}:${payload}`)}`;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return fallback;
  try {
    if (!signingKeyPromise) {
      signingKeyPromise = subtle.importKey(
        "raw",
        new TextEncoder().encode(`${SIGNING_SALT}:${getDeviceId()}`),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
    }
    const key = await signingKeyPromise;
    const signature = await subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(payload),
    );
    return bytesToBase64(new Uint8Array(signature));
  } catch {
    signingKeyPromise = null;
    return fallback;
  }
}

function emptyBucket(): QuotaBucket {
  return { used: 0, chargedIds: [], reservations: [] };
}

function createEmpty(now: number): StoredQuota {
  return {
    version: 2,
    periodStartedAt: now,
    periodEndsAt: now + DAY_MS,
    create: emptyBucket(),
    build: emptyBucket(),
    lastSeenAt: now,
    signature: "",
  };
}

function clampCount(value: unknown, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.floor(value)))
    : 0;
}

function normalizeBucket(value: unknown, limit: number): QuotaBucket {
  if (!value || typeof value !== "object") return emptyBucket();
  const raw = value as Record<string, unknown>;
  const chargedIds = Array.isArray(raw.chargedIds)
    ? [
        ...new Set(
          raw.chargedIds.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
        ),
      ].slice(-MAX_CHARGED_IDS)
    : [];
  const reservations = Array.isArray(raw.reservations)
    ? raw.reservations.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const reservation = entry as Record<string, unknown>;
        return typeof reservation.id === "string" &&
          typeof reservation.at === "number"
          ? [{ id: reservation.id, at: reservation.at }]
          : [];
      })
    : [];
  return {
    used: clampCount(raw.used, limit),
    chargedIds,
    reservations: reservations.slice(-limit),
  };
}

function pruneReservations(bucket: QuotaBucket, now: number): QuotaBucket {
  return {
    ...bucket,
    reservations: bucket.reservations.filter(
      (reservation) => now - reservation.at < RESERVATION_TTL_MS,
    ),
  };
}

function normalize(value: StoredQuota, now: number): StoredQuota {
  const lastSeenAt =
    typeof value.lastSeenAt === "number" && Number.isFinite(value.lastSeenAt)
      ? value.lastSeenAt
      : now;
  // A clock moved backwards must not reopen a period that already started.
  const effectiveNow = Math.max(now, lastSeenAt);
  if (
    !Number.isFinite(value.periodStartedAt) ||
    !Number.isFinite(value.periodEndsAt) ||
    effectiveNow >= value.periodEndsAt
  ) {
    return createEmpty(effectiveNow);
  }
  const next: StoredQuota = {
    ...value,
    version: 2,
    periodStartedAt: value.periodStartedAt,
    periodEndsAt: value.periodEndsAt,
    lastSeenAt: effectiveNow,
    create: normalizeBucket(value.create, QUOTA_LIMITS.create),
    build: normalizeBucket(value.build, QUOTA_LIMITS.build),
    signature: value.signature ?? "",
  };
  next.create = pruneReservations(next.create, effectiveNow);
  next.build = pruneReservations(next.build, effectiveNow);
  return next;
}

function bucketSnapshot(
  bucket: QuotaBucket,
  limit: number,
): QuotaBucketSnapshot {
  const reserved = bucket.reservations.length;
  return {
    limit,
    used: bucket.used,
    reserved,
    remaining: Math.max(0, limit - bucket.used - reserved),
  };
}

function computeSnapshot(value: StoredQuota): QuotaSnapshot {
  return {
    ready,
    create: bucketSnapshot(value.create, QUOTA_LIMITS.create),
    build: bucketSnapshot(value.build, QUOTA_LIMITS.build),
    periodStartedAt: value.periodStartedAt,
    periodEndsAt: value.periodEndsAt,
    history: [...history],
    storageAvailable,
  };
}

function emit(): void {
  snapshot = computeSnapshot(state);
  for (const listener of listeners) listener();
}

function payloadOf(value: StoredQuota): QuotaPayload {
  return {
    version: value.version,
    periodStartedAt: value.periodStartedAt,
    periodEndsAt: value.periodEndsAt,
    create: value.create,
    build: value.build,
    lastSeenAt: value.lastSeenAt,
  };
}

async function persist(): Promise<void> {
  if (!enforcementEnabled) return;
  const store = storage();
  if (!store) {
    storageAvailable = false;
    return;
  }
  try {
    const payload = payloadOf(state);
    const signature = await sign(JSON.stringify(payload));
    state.signature = signature;
    const raw = JSON.stringify({ ...payload, signature });
    let persisted = false;
    try {
      store.setItem(STORAGE_KEY, raw);
      persisted = true;
    } catch {
      // The mirror may still be writable.
    }
    try {
      store.setItem(BACKUP_KEY, raw);
      persisted = true;
    } catch {
      // The primary copy may still be writable.
    }
    if (!persisted) storageAvailable = false;
  } catch {
    // In-memory counters still work for this run.
  }
}

async function readStored(key: string): Promise<StoredQuota | null> {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.signature !== "string") return null;
    const { signature, ...payload } = record;
    const expected = await sign(JSON.stringify(payload));
    if (signature !== expected) return null;
    return {
      version: 2,
      periodStartedAt: Number(record.periodStartedAt),
      periodEndsAt: Number(record.periodEndsAt),
      create: record.create as QuotaBucket,
      build: record.build as QuotaBucket,
      lastSeenAt: Number(record.lastSeenAt),
      signature,
    };
  } catch {
    return null;
  }
}

function normalizeHistory(value: unknown): QuotaHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const record = entry as Record<string, unknown>;
      if (
        typeof record.id !== "string" ||
        !["create", "build", "all"].includes(String(record.kind)) ||
        !["charged", "released", "reset"].includes(String(record.action)) ||
        typeof record.at !== "number" ||
        !Number.isFinite(record.at)
      ) {
        return [];
      }
      return [
        {
          id: record.id,
          kind: record.kind as QuotaHistoryEntry["kind"],
          action: record.action as QuotaHistoryAction,
          at: record.at,
        },
      ];
    })
    .slice(-MAX_HISTORY_ENTRIES);
}

async function readHistory(): Promise<QuotaHistoryEntry[]> {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return [];
    const record = parsed as Record<string, unknown>;
    if (typeof record.signature !== "string") return [];
    const { signature, ...payload } = record;
    const expected = await sign(JSON.stringify(payload));
    if (signature !== expected) return [];
    return normalizeHistory(record.entries);
  } catch {
    return [];
  }
}

async function persistHistory(): Promise<void> {
  if (!enforcementEnabled) return;
  const store = storage();
  if (!store) return;
  try {
    const payload = { version: 1, entries: history };
    const signature = await sign(JSON.stringify(payload));
    store.setItem(HISTORY_KEY, JSON.stringify({ ...payload, signature }));
  } catch {
    // History is diagnostic; quota enforcement does not depend on it.
  }
}

async function recordHistory(
  entry: Omit<QuotaHistoryEntry, "id" | "at">,
): Promise<void> {
  history = [...history, { ...entry, id: randomId(), at: Date.now() }].slice(
    -MAX_HISTORY_ENTRIES,
  );
  await persistHistory();
}

async function readBestStored(): Promise<StoredQuota | null> {
  const [primary, backup] = await Promise.all([
    readStored(STORAGE_KEY),
    readStored(BACKUP_KEY),
  ]);
  return (
    [primary, backup]
      .filter((value): value is StoredQuota => value !== null)
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0] ?? null
  );
}

async function reloadFromStorage(): Promise<void> {
  if (!enforcementEnabled) return;
  const [stored, storedHistory] = await Promise.all([
    readBestStored(),
    readHistory(),
  ]);
  if (!stored) return;
  history = storedHistory;
  state = normalize(stored, Date.now());
  periodAnchored = state.periodStartedAt === stored.periodStartedAt;
  emit();
}

let storageListenerAttached = false;

function attachStorageListener(): void {
  if (typeof window === "undefined" || storageListenerAttached) return;
  storageListenerAttached = true;
  window.addEventListener("storage", (event) => {
    if (event.key === null) {
      state = createEmpty(Date.now());
      history = [];
      periodAnchored = false;
      emit();
      return;
    }
    if (
      event.key !== STORAGE_KEY &&
      event.key !== BACKUP_KEY &&
      event.key !== HISTORY_KEY
    ) {
      return;
    }
    void reloadFromStorage();
  });
}

async function load(): Promise<void> {
  if (!enforcementEnabled) {
    storageAvailable = true;
    ready = true;
    emit();
    return;
  }
  storageAvailable = quotaStorageAvailable();
  const [stored, storedHistory] = await Promise.all([
    readBestStored(),
    readHistory(),
  ]);
  history = storedHistory;
  state = normalize(stored ?? createEmpty(Date.now()), Date.now());
  periodAnchored =
    stored !== null && state.periodStartedAt === stored.periodStartedAt;
  ready = true;
  attachStorageListener();
  // A page view must not start or persist a period; the first reservation
  // writes it. This keeps browsing free and avoids a storage write per view.
  if (stored) await persist();
  emit();
}

export function initializeQuotaStore(): Promise<void> {
  if (!loadPromise) {
    loadPromise = load().catch(() => {
      state = createEmpty(Date.now());
      periodAnchored = false;
      ready = true;
      emit();
    });
  }
  return loadPromise;
}

export function newQuotaOperationId(): string {
  return randomId();
}

export function getQuotaSnapshot(): QuotaSnapshot {
  return snapshot;
}

function ensureRefreshLoop(): void {
  if (typeof window === "undefined") return;
  if (!refreshTimer) {
    refreshTimer = window.setInterval(() => {
      void refreshQuota();
    }, REFRESH_INTERVAL_MS);
  }
  if (!visibilityHandler && typeof document !== "undefined") {
    visibilityHandler = () => {
      if (!document.hidden) void refreshQuota();
    };
    document.addEventListener("visibilitychange", visibilityHandler);
  }
}

function stopRefreshLoop(): void {
  if (refreshTimer) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (visibilityHandler) {
    document.removeEventListener("visibilitychange", visibilityHandler);
    visibilityHandler = null;
  }
}

export function subscribeQuota(listener: () => void): () => void {
  listeners.add(listener);
  ensureRefreshLoop();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopRefreshLoop();
  };
}

function withCrossTabLock<T>(run: () => Promise<T> | T): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return Promise.resolve(run());
  try {
    return locks.request("openhands-quota", { mode: "exclusive" }, () => run());
  } catch {
    return Promise.resolve(run());
  }
}

function exclusive<T>(run: () => Promise<T> | T): Promise<T> {
  const locked = () => withCrossTabLock(run);
  const next = mutationQueue.then(locked, locked);
  mutationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function withCurrentPeriod(): void {
  const before = state.periodStartedAt;
  state = normalize(state, Date.now());
  if (state.periodStartedAt !== before) periodAnchored = false;
}

function anchorPeriod(): void {
  if (periodAnchored) return;
  const now = Date.now();
  state.periodStartedAt = now;
  state.periodEndsAt = now + DAY_MS;
  state.lastSeenAt = now;
  periodAnchored = true;
}

export async function reserveQuota(
  kind: QuotaKind,
  operationId: string,
): Promise<QuotaReservationResult> {
  if (!enforcementEnabled) return { ok: true };
  await initializeQuotaStore();
  return exclusive(async () => {
    storageAvailable = quotaStorageAvailable();
    if (!storageAvailable) {
      emit();
      return { ok: false, reason: "unavailable" };
    }
    await reloadFromStorage();
    withCurrentPeriod();
    anchorPeriod();
    const bucket = state[kind];
    if (bucket.chargedIds.includes(operationId)) {
      return { ok: true, duplicate: true };
    }
    if (bucket.reservations.some((item) => item.id === operationId)) {
      return { ok: true, duplicate: true };
    }
    if (bucket.used + bucket.reservations.length >= QUOTA_LIMITS[kind]) {
      return { ok: false, reason: "exhausted" };
    }
    bucket.reservations.push({ id: operationId, at: Date.now() });
    state.lastSeenAt = Math.max(state.lastSeenAt, Date.now());
    await persist();
    emit();
    return { ok: true };
  });
}

export async function commitQuota(
  kind: QuotaKind,
  operationId: string,
): Promise<QuotaCommitResult> {
  if (!enforcementEnabled) return { charged: false };
  await initializeQuotaStore();
  return exclusive(async () => {
    storageAvailable = quotaStorageAvailable();
    await reloadFromStorage();
    withCurrentPeriod();
    anchorPeriod();
    const bucket = state[kind];
    if (bucket.chargedIds.includes(operationId)) {
      return { charged: false, duplicate: true };
    }
    const reservationIndex = bucket.reservations.findIndex(
      (item) => item.id === operationId,
    );
    if (reservationIndex >= 0) {
      bucket.reservations.splice(reservationIndex, 1);
    }
    if (bucket.used >= QUOTA_LIMITS[kind]) {
      await persist();
      emit();
      return { charged: false, reason: "exhausted" };
    }
    bucket.used += 1;
    bucket.chargedIds = [...bucket.chargedIds, operationId].slice(
      -MAX_CHARGED_IDS,
    );
    state.lastSeenAt = Math.max(state.lastSeenAt, Date.now());
    await persist();
    await recordHistory({ kind, action: "charged" });
    emit();
    return { charged: true };
  });
}

export async function releaseQuota(
  kind: QuotaKind,
  operationId: string,
): Promise<void> {
  if (!enforcementEnabled) return;
  await initializeQuotaStore();
  await exclusive(async () => {
    await reloadFromStorage();
    withCurrentPeriod();
    const bucket = state[kind];
    const before = bucket.reservations.length;
    bucket.reservations = bucket.reservations.filter(
      (item) => item.id !== operationId,
    );
    if (bucket.reservations.length !== before) {
      await persist();
      await recordHistory({ kind, action: "released" });
      emit();
    }
  });
}

/** Re-normalize after time passes so an expired period resets the counters. */
export async function refreshQuota(): Promise<void> {
  if (!enforcementEnabled) return;
  await initializeQuotaStore();
  await exclusive(async () => {
    await reloadFromStorage();
    const before = state.periodStartedAt;
    const wasAnchored = periodAnchored;
    withCurrentPeriod();
    const reset = wasAnchored && state.periodStartedAt !== before;
    if (reset) {
      await persist();
      await recordHistory({ kind: "all", action: "reset" });
    }
    emit();
  });
}

/** Test seam: unit tests run without a real daily budget. */
export function setQuotaEnforcementForTests(enabled: boolean): void {
  enforcementEnabled = enabled;
  if (!enabled) {
    state = createEmpty(Date.now());
    history = [];
    storageAvailable = true;
    periodAnchored = false;
    ready = true;
    emit();
  }
}

/** Test seam: reload from storage after a test edits localStorage. */
export function resetQuotaStoreForTests(): void {
  state = createEmpty(Date.now());
  history = [];
  storageAvailable = true;
  periodAnchored = false;
  ready = false;
  loadPromise = null;
  snapshot = computeSnapshot(state);
  emit();
}
