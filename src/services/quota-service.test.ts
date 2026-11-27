import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  QUOTA_LIMITS,
  commitQuota,
  getQuotaSnapshot,
  initializeQuotaStore,
  refreshQuota,
  releaseQuota,
  reserveQuota,
  resetQuotaStoreForTests,
  setQuotaEnforcementForTests,
} from "./quota-service";

const STORAGE_KEY = "openhands.quota.v2";

describe("quota-service", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    setQuotaEnforcementForTests(true);
    resetQuotaStoreForTests();
    await initializeQuotaStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setQuotaEnforcementForTests(false);
    window.localStorage.clear();
  });

  it("does not start a period or charge just by loading", () => {
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(getQuotaSnapshot()).toMatchObject({
      create: { used: 0, reserved: 0, remaining: QUOTA_LIMITS.create },
      build: { used: 0, reserved: 0, remaining: QUOTA_LIMITS.build },
    });
  });

  it("starts the 24-hour window at the first operation, not at page load", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
    resetQuotaStoreForTests();
    window.localStorage.clear();
    await initializeQuotaStore();

    vi.setSystemTime(new Date("2026-01-01T15:00:00Z"));
    await reserveQuota("build", "build-later");

    expect(getQuotaSnapshot().periodEndsAt).toBe(
      Date.parse("2026-01-02T15:00:00Z"),
    );
  });

  it("charges a creation only after it is committed", async () => {
    await reserveQuota("create", "create-1");
    expect(getQuotaSnapshot().create).toMatchObject({
      used: 0,
      reserved: 1,
      remaining: QUOTA_LIMITS.create - 1,
    });

    await commitQuota("create", "create-1");

    expect(getQuotaSnapshot().create).toMatchObject({
      used: 1,
      reserved: 0,
      remaining: QUOTA_LIMITS.create - 1,
    });
    expect(getQuotaSnapshot().build.remaining).toBe(QUOTA_LIMITS.build);
  });

  it("does not charge the same operation twice", async () => {
    await reserveQuota("create", "create-1");
    await commitQuota("create", "create-1");
    await commitQuota("create", "create-1");

    expect(getQuotaSnapshot().create.used).toBe(1);
  });

  it("records recent activity and restores it after a reload", async () => {
    await reserveQuota("create", "create-1");
    await commitQuota("create", "create-1");
    await reserveQuota("build", "build-1");
    await releaseQuota("build", "build-1");

    expect(getQuotaSnapshot().history).toMatchObject([
      { kind: "create", action: "charged" },
      { kind: "build", action: "released" },
    ]);

    resetQuotaStoreForTests();
    await initializeQuotaStore();

    expect(getQuotaSnapshot().history).toHaveLength(2);
    expect(getQuotaSnapshot().history[0]).toMatchObject({
      kind: "create",
      action: "charged",
    });
  });

  it("returns a reservation when the operation fails", async () => {
    await reserveQuota("build", "build-1");
    await releaseQuota("build", "build-1");

    expect(getQuotaSnapshot().build).toMatchObject({
      used: 0,
      reserved: 0,
      remaining: QUOTA_LIMITS.build,
    });
  });

  it("keeps creation and build balances independent", async () => {
    for (let index = 0; index < QUOTA_LIMITS.create; index += 1) {
      const id = `create-${index}`;
      await reserveQuota("create", id);
      await commitQuota("create", id);
    }

    expect(getQuotaSnapshot().create.remaining).toBe(0);
    expect(getQuotaSnapshot().build.remaining).toBe(QUOTA_LIMITS.build);
    await expect(reserveQuota("create", "create-over")).resolves.toMatchObject({
      ok: false,
      reason: "exhausted",
    });
    await expect(reserveQuota("build", "build-ok")).resolves.toMatchObject({
      ok: true,
    });
  });

  it("resets the whole budget after 24 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
    expect(Date.now()).toBe(Date.parse("2026-01-01T10:00:00Z"));
    resetQuotaStoreForTests();
    window.localStorage.clear();
    await initializeQuotaStore();
    await reserveQuota("create", "create-1");
    await commitQuota("create", "create-1");
    expect(getQuotaSnapshot().create.used).toBe(1);

    vi.setSystemTime(new Date("2026-01-02T10:00:01Z"));
    await refreshQuota();

    expect(getQuotaSnapshot().create).toMatchObject({
      used: 0,
      reserved: 0,
      remaining: QUOTA_LIMITS.create,
    });
  });

  it("does not reset when the clock moves backwards", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
    resetQuotaStoreForTests();
    window.localStorage.clear();
    await initializeQuotaStore();
    await reserveQuota("create", "create-1");
    await commitQuota("create", "create-1");

    vi.setSystemTime(new Date("2025-12-31T10:00:00Z"));
    await refreshQuota();

    expect(getQuotaSnapshot().create.used).toBe(1);
  });

  it("keeps the mirror copy when the primary storage write fails", async () => {
    const originalSetItem = Storage.prototype.setItem;
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, key, value) {
        if (key === "openhands.quota.v2") {
          throw new Error("primary blocked");
        }
        return originalSetItem.call(this, key, value);
      });

    await expect(reserveQuota("create", "mirror-1")).resolves.toEqual({
      ok: true,
    });
    expect(getQuotaSnapshot().create.reserved).toBe(1);

    setItem.mockRestore();
  });

  it("fails closed when the browser rejects quota storage writes", async () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("storage blocked");
      });

    await expect(reserveQuota("create", "blocked")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(getQuotaSnapshot().storageAvailable).toBe(false);

    setItem.mockRestore();
  });

  it("restores counters from the mirrored copy when one copy is edited", async () => {
    await reserveQuota("create", "create-1");
    await commitQuota("create", "create-1");
    const raw = window.localStorage.getItem(STORAGE_KEY);
    expect(raw).toBeTruthy();
    window.localStorage.setItem(
      STORAGE_KEY,
      raw!.replace('"used":1', '"used":0'),
    );

    resetQuotaStoreForTests();
    await initializeQuotaStore();

    expect(getQuotaSnapshot().create.used).toBe(1);
  });
});
