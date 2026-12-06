import { beforeEach, describe, expect, it } from "vitest";

import { executeSettingsTool } from "#/services/settings-tool-invocation";
import { SettingsEngine, type SettingValue } from "#/services/settings-engine";
import { SETTING_DEFINITIONS } from "#/services/settings-engine/registry";

function memoryEngine(initial: Record<string, SettingValue> = {}) {
  const values: Record<string, SettingValue> = { ...initial };
  const engine = new SettingsEngine(
    {
      read: () => values,
      write: (key, value) => {
        values[key] = value;
      },
    },
    { storage: null },
  );
  return { engine, values };
}

describe("settings tool", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("lists every setting with the metadata the agent needs", async () => {
    const { engine } = memoryEngine();

    const result = await executeSettingsTool(engine, "list_settings");

    expect(result.status).toBe("listed");
    const settings = result.settings as Array<Record<string, unknown>>;
    expect(settings).toHaveLength(SETTING_DEFINITIONS.length);
    expect(settings.find((entry) => entry.key === "font_scale")).toMatchObject({
      group: "appearance",
      kind: "number",
      label: "Font size",
      sensitive: false,
    });
    expect(settings.find((entry) => entry.key === "llm_api_key")).toMatchObject(
      { sensitive: true },
    );
  });

  it("applies an ordinary change and can undo it", async () => {
    const { engine, values } = memoryEngine();

    const updated = await executeSettingsTool(engine, "set_setting", {
      key: "font_scale",
      value: 1.25,
    });
    expect(updated).toMatchObject({ status: "updated", value: 1.25 });
    expect(values.font_scale).toBe(1.25);

    const undone = await executeSettingsTool(engine, "undo_setting");
    expect(undone).toMatchObject({ status: "reverted", key: "font_scale" });
    expect(values.font_scale).toBe(1);
  });

  it("requires confirmation before a sensitive change", async () => {
    const { engine, values } = memoryEngine({ confirm_destructive: true });

    const refused = await executeSettingsTool(engine, "set_setting", {
      key: "confirm_destructive",
      value: false,
    });
    expect(refused.status).toBe("confirmation-required");
    expect(values.confirm_destructive).toBe(true);

    const confirmed = await executeSettingsTool(engine, "set_setting", {
      key: "confirm_destructive",
      value: false,
      confirm: true,
    });
    expect(confirmed.status).toBe("updated");
    expect(values.confirm_destructive).toBe(false);
  });

  it("rejects unknown keys and invalid values with guidance", async () => {
    const { engine } = memoryEngine();

    expect(
      await executeSettingsTool(engine, "get_setting", { key: "nope" }),
    ).toMatchObject({ status: "unknown-key" });

    const invalid = await executeSettingsTool(engine, "set_setting", {
      key: "density",
      value: "airy",
    });
    expect(invalid.status).toBe("invalid-value");
    expect(invalid.message).toContain("compact");
  });
});
