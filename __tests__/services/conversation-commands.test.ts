import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  __resetConversationCommandsForTests,
  executeConversationCommand,
  registerConversationCommands,
  runConversationCommand,
  undoLastConversationCommand,
} from "#/services/conversation-commands";
import { useConversationCommandLogStore } from "#/stores/conversation-command-log-store";

function resetState() {
  __resetConversationCommandsForTests();
  useConversationCommandLogStore.setState({ entries: [] });
}

describe("conversation commands", () => {
  beforeEach(resetState);

  it("runs a read command for the agent and records it for the recents list", () => {
    const run = vi.fn();
    registerConversationCommands([{ id: "workspace-files", run }]);

    const result = executeConversationCommand("workspace-files", {
      source: "agent",
    });

    expect(result).toEqual({ ok: true, commandId: "workspace-files" });
    expect(run).toHaveBeenCalledTimes(1);
    expect(useConversationCommandLogStore.getState().entries).toMatchObject([
      { commandId: "workspace-files", source: "agent", permission: "read" },
    ]);
  });

  it("refuses a destructive command from the agent but lets the user run it", () => {
    const run = vi.fn();
    registerConversationCommands([{ id: "compact-context", run }]);

    const agentResult = executeConversationCommand("compact-context", {
      source: "agent",
    });

    expect(agentResult).toMatchObject({
      ok: false,
      reason: "confirmation-required",
    });
    expect(run).not.toHaveBeenCalled();

    expect(runConversationCommand("compact-context")).toBe(false);

    expect(
      executeConversationCommand("compact-context", { source: "user" }).ok,
    ).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses user-gesture commands from the agent and ignores unknown ids", () => {
    const run = vi.fn();
    registerConversationCommands([{ id: "attach-files", run }]);

    expect(
      executeConversationCommand("attach-files", { source: "agent" }),
    ).toMatchObject({ ok: false, reason: "agent-not-allowed" });
    expect(run).not.toHaveBeenCalled();

    expect(
      executeConversationCommand("does-not-exist", { source: "user" }),
    ).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it("rejects arguments the command does not declare or with the wrong type", () => {
    const run = vi.fn();
    registerConversationCommands([{ id: "build-project", run }]);

    expect(
      executeConversationCommand("build-project", {
        source: "agent",
        args: { instructions: "focus on the API" },
      }).ok,
    ).toBe(true);
    expect(run).toHaveBeenCalledWith({ instructions: "focus on the API" });

    expect(
      executeConversationCommand("build-project", {
        source: "agent",
        args: { instructions: 42 },
      }),
    ).toMatchObject({ ok: false, reason: "invalid-arguments" });

    expect(
      executeConversationCommand("build-project", {
        source: "agent",
        args: { depth: "deep" },
      }),
    ).toMatchObject({ ok: false, reason: "invalid-arguments" });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("undoes the newest command that registered an undo", async () => {
    const theme = { value: "dark" };
    const restore = vi.fn(() => {
      theme.value = "light";
    });
    registerConversationCommands([
      {
        id: "toggle-theme",
        run: () => {
          theme.value = "dark";
          return restore;
        },
      },
    ]);

    executeConversationCommand("toggle-theme", { source: "user" });

    await expect(undoLastConversationCommand()).resolves.toBe("toggle-theme");
    expect(restore).toHaveBeenCalledTimes(1);
    expect(theme.value).toBe("light");
    expect(useConversationCommandLogStore.getState().entries).toHaveLength(0);
    await expect(undoLastConversationCommand()).resolves.toBeNull();
  });

  it("reports a failing command without logging it", () => {
    registerConversationCommands([
      {
        id: "terminal",
        run: () => {
          throw new Error("no conversation yet");
        },
      },
    ]);

    expect(
      executeConversationCommand("terminal", { source: "user" }),
    ).toMatchObject({ ok: false, reason: "failed" });
    expect(useConversationCommandLogStore.getState().entries).toHaveLength(0);
  });
});
