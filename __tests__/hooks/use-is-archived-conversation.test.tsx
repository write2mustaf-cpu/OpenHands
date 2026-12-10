import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
import { RUNTIME_STARTUP_GRACE_MS } from "#/utils/conversation-archive-status";
import type { SandboxStatus } from "#/api/conversation-service/agent-server-conversation-service.types";

vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: vi.fn(),
}));

const RECENT = new Date(Date.now() - 30_000).toISOString();
const OLD = new Date(Date.now() - RUNTIME_STARTUP_GRACE_MS - 1).toISOString();

function mockConversation(
  sandbox_status: SandboxStatus | null,
  created_at: string,
) {
  vi.mocked(useActiveConversation).mockReturnValue({
    data: { sandbox_status, created_at },
  } as unknown as ReturnType<typeof useActiveConversation>);
}

describe("useIsArchivedConversation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each<[SandboxStatus, string]>([
    ["MISSING", RECENT],
    ["ERROR", RECENT],
  ])(
    "keeps a recently created %s runtime writable during startup",
    (sandboxStatus, createdAt) => {
      mockConversation(sandboxStatus, createdAt);

      const { result } = renderHook(() => useIsArchivedConversation());

      expect(result.current).toBe(false);
    },
  );

  it.each<[SandboxStatus, string]>([
    ["MISSING", OLD],
    ["ERROR", OLD],
  ])(
    "marks a %s runtime read-only after the startup grace window",
    (sandboxStatus, createdAt) => {
      mockConversation(sandboxStatus, createdAt);

      const { result } = renderHook(() => useIsArchivedConversation());

      expect(result.current).toBe(true);
    },
  );

  it("leaves a running runtime writable", () => {
    mockConversation("RUNNING", OLD);

    const { result } = renderHook(() => useIsArchivedConversation());

    expect(result.current).toBe(false);
  });
});
