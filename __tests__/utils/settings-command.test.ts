import { describe, expect, it } from "vitest";
import { parseSettingsCommand } from "#/utils/settings-command";

describe("parseSettingsCommand", () => {
  it("ignores ordinary chat messages", () => {
    expect(parseSettingsCommand("settings look nice")).toBeNull();
    expect(parseSettingsCommand("/settingsx")).toBeNull();
  });

  it("lists settings when no verb is given", () => {
    expect(parseSettingsCommand("/settings")).toEqual({ action: "list" });
    expect(parseSettingsCommand("  /settings list  ")).toEqual({
      action: "list",
    });
  });

  it("reads a single setting", () => {
    expect(parseSettingsCommand("/settings get theme")).toEqual({
      action: "get",
      key: "theme",
    });
  });

  it("parses set with quoted values and confirmation", () => {
    expect(
      parseSettingsCommand('/settings set confirmation_mode "true" --confirm'),
    ).toEqual({
      action: "set",
      key: "confirmation_mode",
      value: "true",
      confirm: true,
    });
  });

  it("parses reset for one key or everything", () => {
    expect(parseSettingsCommand("/settings reset theme")).toEqual({
      action: "reset",
      key: "theme",
      confirm: false,
    });
    expect(parseSettingsCommand("/settings reset --confirm")).toEqual({
      action: "reset",
      key: undefined,
      confirm: true,
    });
  });

  it("falls back to help for incomplete input", () => {
    expect(parseSettingsCommand("/settings set theme")).toEqual({
      action: "help",
    });
    expect(parseSettingsCommand("/settings unknown")).toEqual({
      action: "help",
    });
  });
});
