import { describe, expect, it } from "vitest";
import {
  RUNTIME_STARTUP_GRACE_MS,
  isEffectivelyArchivedConversation,
  isMissingSandboxAfterStartup,
  isMissingSandboxStatus,
  isRuntimeUnavailableAfterStartup,
  isRuntimeUnavailableSandboxStatus,
} from "#/utils/conversation-archive-status";
import type { SandboxStatus } from "#/api/conversation-service/agent-server-conversation-service.types";

const NOW = Date.parse("2026-01-01T12:00:00Z");
const RECENT = new Date(NOW - 30_000).toISOString();
const OLD = new Date(NOW - RUNTIME_STARTUP_GRACE_MS - 1).toISOString();

describe("conversation archive predicates", () => {
  it.each<[SandboxStatus | null | undefined, boolean]>([
    ["MISSING", true],
    ["ERROR", false],
    ["PAUSED", false],
    ["RUNNING", false],
    ["STARTING", false],
    [null, false],
    [undefined, false],
  ])("isMissingSandboxStatus(%s) === %s", (status, expected) => {
    expect(isMissingSandboxStatus(status)).toBe(expected);
  });

  it.each<[SandboxStatus | null | undefined, boolean]>([
    ["MISSING", true],
    ["ERROR", true],
    ["PAUSED", false],
    ["RUNNING", false],
    [null, false],
    [undefined, false],
  ])("isRuntimeUnavailableSandboxStatus(%s) === %s", (status, expected) => {
    expect(isRuntimeUnavailableSandboxStatus(status)).toBe(expected);
  });

  it("treats a missing runtime as effectively archived", () => {
    expect(isEffectivelyArchivedConversation("MISSING", false)).toBe(true);
  });

  it("treats an explicit archive as effectively archived", () => {
    expect(isEffectivelyArchivedConversation(null, true)).toBe(true);
    expect(isEffectivelyArchivedConversation("RUNNING", true)).toBe(true);
  });

  it("does not treat an errored runtime as archived on its own", () => {
    expect(isEffectivelyArchivedConversation("ERROR", false)).toBe(false);
  });

  it("does not treat a running runtime as archived on its own", () => {
    expect(isEffectivelyArchivedConversation("RUNNING", false)).toBe(false);
    expect(isEffectivelyArchivedConversation(null, false)).toBe(false);
  });

  it("keeps a recently created conversation out of the archived/read-only state during startup", () => {
    expect(isRuntimeUnavailableAfterStartup("MISSING", RECENT, NOW)).toBe(
      false,
    );
    expect(isRuntimeUnavailableAfterStartup("ERROR", RECENT, NOW)).toBe(false);
    expect(isMissingSandboxAfterStartup("MISSING", RECENT, NOW)).toBe(false);
    expect(
      isEffectivelyArchivedConversation("MISSING", false, RECENT, NOW),
    ).toBe(false);
  });

  it("treats an unavailable runtime as archived after the startup grace window", () => {
    expect(isRuntimeUnavailableAfterStartup("MISSING", OLD, NOW)).toBe(true);
    expect(isRuntimeUnavailableAfterStartup("ERROR", OLD, NOW)).toBe(true);
    expect(isMissingSandboxAfterStartup("MISSING", OLD, NOW)).toBe(true);
    expect(isEffectivelyArchivedConversation("MISSING", false, OLD, NOW)).toBe(
      true,
    );
  });

  it("keeps an explicit archive even during the startup grace window", () => {
    expect(
      isEffectivelyArchivedConversation("MISSING", true, RECENT, NOW),
    ).toBe(true);
  });

  it("does not infer archive state from an errored runtime", () => {
    expect(isMissingSandboxAfterStartup("ERROR", OLD, NOW)).toBe(false);
  });
});
