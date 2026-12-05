import { describe, expect, it } from "vitest";
import {
  SettingsEngine,
  executeSettingsCommand,
} from "#/services/settings-engine";
import type { SettingValue } from "#/services/settings-engine";

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

function createEngine(initial: Record<string, unknown> = {}) {
  const state: Record<string, unknown> = { ...initial };
  const writes: Array<[string, SettingValue]> = [];
  const storage = createStorage();
  let clock = 1_000;
  const engine = new SettingsEngine(
    {
      read: () => state,
      write: (key, value) => {
        state[key] = value;
        writes.push([key, value]);
      },
    },
    { storage, now: () => clock++ },
  );
  return { engine, state, writes, storage };
}

describe("SettingsEngine", () => {
  it("lists every known setting with its current or default value", () => {
    const { engine } = createEngine({ theme: "light-plus" });
    const listed = engine.list();

    expect(listed.length).toBeGreaterThan(0);
    expect(
      listed.find((entry) => entry.definition.key === "theme")?.value,
    ).toBe("light-plus");
    expect(
      listed.find((entry) => entry.definition.key === "language")?.value,
    ).toBe("en");
  });

  it("updates a value, records a change and persists history", async () => {
    const { engine, state, writes, storage } = createEngine();

    const result = await engine.set("theme", "paper");

    expect(result).toMatchObject({
      status: "updated",
      change: { key: "theme", from: "openhands-neutral", to: "paper" },
    });
    expect(state.theme).toBe("paper");
    expect(writes).toEqual([["theme", "paper"]]);
    expect(storage.getItem("openhands-settings-engine-history")).toContain(
      '"key":"theme"',
    );
  });

  it("reverts the last change with undo", async () => {
    const { engine, state } = createEngine();
    await engine.set("theme", "paper");
    await engine.set("language", "ar");

    const result = await engine.undo();

    expect(result).toMatchObject({
      status: "reverted",
      change: { key: "language", from: "en", to: "ar" },
    });
    expect(state.language).toBe("en");
    expect(state.theme).toBe("paper");
    expect(engine.historyEntries()).toHaveLength(1);
  });

  it("reports when there is nothing to undo", async () => {
    const { engine } = createEngine();
    await expect(engine.undo()).resolves.toEqual({ status: "nothing-to-undo" });
  });

  it("requires confirmation before changing a sensitive setting", async () => {
    const { engine, state } = createEngine();

    const blocked = await engine.set("confirmation_mode", true);

    expect(blocked).toEqual({
      status: "confirmation-required",
      key: "confirmation_mode",
    });
    expect(state.confirmation_mode).toBeUndefined();

    const confirmed = await engine.set("confirmation_mode", true, {
      confirm: true,
    });
    expect(confirmed.status).toBe("updated");
    expect(state.confirmation_mode).toBe(true);
  });

  it("coerces booleans, numbers and null values", async () => {
    const { engine, state } = createEngine();

    await engine.set("enable_sound_notifications", "on");
    await engine.set("max_iterations", "12");
    await engine.set("max_iterations", "null");

    expect(state.enable_sound_notifications).toBe(true);
    expect(state.max_iterations).toBeNull();
  });

  it("rejects values that do not match the setting type", async () => {
    const { engine } = createEngine();

    await expect(engine.set("theme", "neon")).resolves.toEqual({
      status: "invalid-value",
      key: "theme",
      expected:
        "openhands-deepsea | openhands-neutral | openhands-neo | light-plus | solarized-light | paper",
    });
    await expect(engine.set("max_iterations", "many")).resolves.toMatchObject({
      status: "invalid-value",
      key: "max_iterations",
    });
  });

  it("reports unknown keys without writing", async () => {
    const { engine, writes } = createEngine();

    await expect(engine.set("nope", "x")).resolves.toEqual({
      status: "unknown-key",
      key: "nope",
    });
    expect(writes).toEqual([]);
  });

  it("does not record a change when the value is unchanged", async () => {
    const { engine, writes } = createEngine({ theme: "paper" });

    await expect(engine.set("theme", "paper")).resolves.toEqual({
      status: "unchanged",
      key: "theme",
    });
    expect(writes).toEqual([]);
    expect(engine.historyEntries()).toHaveLength(0);
  });

  it("resets a single setting", async () => {
    const { engine, state } = createEngine({ theme: "paper" });

    const result = await engine.reset("theme");

    expect(result).toMatchObject({ status: "reset" });
    expect(state.theme).toBe("openhands-neutral");
  });

  it("requires confirmation when a full reset would clear a sensitive setting", async () => {
    const { engine, state } = createEngine({ confirmation_mode: true });

    const blocked = await engine.reset();

    expect(blocked).toEqual({
      status: "confirmation-required",
      key: "confirmation_mode",
    });
    expect(state.confirmation_mode).toBe(true);

    const confirmed = await engine.reset(undefined, { confirm: true });
    expect(confirmed.status).toBe("reset");
    expect(state.confirmation_mode).toBe(false);
  });

  it("keeps history across engine instances sharing storage", async () => {
    const storage = createStorage();
    const state: Record<string, unknown> = {};
    const adapter = {
      read: () => state,
      write: (key: string, value: SettingValue) => {
        state[key] = value;
      },
    };
    const first = new SettingsEngine(adapter, { storage });
    await first.set("theme", "paper");

    const second = new SettingsEngine(adapter, { storage });
    expect(second.historyEntries()).toHaveLength(1);
    await second.undo();
    expect(state.theme).toBe("openhands-neutral");
  });
});

describe("executeSettingsCommand", () => {
  function setup() {
    const state: Record<string, unknown> = {};
    const storage = createStorage();
    const engine = new SettingsEngine(
      {
        read: () => state,
        write: (key, value) => {
          state[key] = value;
        },
      },
      { storage },
    );
    return { engine, state };
  }

  it("lists, reads and writes settings", async () => {
    const { engine, state } = setup();

    await expect(
      executeSettingsCommand(engine, { action: "list" }),
    ).resolves.toMatchObject({ status: "listed" });

    await expect(
      executeSettingsCommand(engine, { action: "get", key: "theme" }),
    ).resolves.toEqual({ status: "value", key: "theme", value: "openhands-neutral" });

    await expect(
      executeSettingsCommand(engine, {
        action: "set",
        key: "theme",
        value: "paper",
        confirm: false,
      }),
    ).resolves.toEqual({ status: "updated", key: "theme", value: "paper" });
    expect(state.theme).toBe("paper");
  });

  it("surfaces confirmation, validation and unknown-key failures", async () => {
    const { engine } = setup();

    await expect(
      executeSettingsCommand(engine, {
        action: "set",
        key: "confirmation_mode",
        value: "true",
        confirm: false,
      }),
    ).resolves.toEqual({
      status: "confirmation-required",
      key: "confirmation_mode",
    });

    await expect(
      executeSettingsCommand(engine, {
        action: "set",
        key: "theme",
        value: "neon",
        confirm: false,
      }),
    ).resolves.toMatchObject({ status: "invalid-value", key: "theme" });

    await expect(
      executeSettingsCommand(engine, { action: "get", key: "missing" }),
    ).resolves.toEqual({
      status: "value",
      key: "missing",
      value: undefined,
    });
  });

  it("reports history and undoes the last change", async () => {
    const { engine } = setup();
    await engine.set("theme", "paper");

    await expect(
      executeSettingsCommand(engine, { action: "history" }),
    ).resolves.toMatchObject({ status: "history", entries: [{ key: "theme" }] });

    await expect(
      executeSettingsCommand(engine, { action: "undo" }),
    ).resolves.toEqual({
      status: "reverted",
      key: "theme",
      value: "openhands-neutral",
    });

    await expect(
      executeSettingsCommand(engine, { action: "undo" }),
    ).resolves.toEqual({ status: "nothing-to-undo" });
  });
});
