import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import TelegramBotSettings from "#/components/features/settings/telegram-bot";
import type { TelegramState } from "#/api/telegram-service/telegram-service.types";
import {
  useTelegramEventStream,
  useTelegramMutations,
  useTelegramState,
} from "#/hooks/query/use-telegram-bot";
import { useActiveBackend } from "#/contexts/active-backend-context";

const i18nState = vi.hoisted(() => ({ language: "en" }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: i18nState.language },
  }),
}));

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: vi.fn(),
}));

vi.mock("#/hooks/query/use-telegram-bot", () => ({
  useTelegramState: vi.fn(),
  useTelegramMutations: vi.fn(),
  useTelegramEventStream: vi.fn(),
}));

vi.mock("#/utils/copy-to-clipboard", () => ({
  copyToClipboard: vi.fn().mockResolvedValue(true),
}));

vi.mock("#/utils/custom-toast-handlers", () => ({
  displayErrorToast: vi.fn(),
  displaySuccessToast: vi.fn(),
}));

const BOT = {
  id: 777,
  username: "canvas_bot",
  firstName: "Canvas Bot",
  canJoinGroups: true,
};

function makeState(overrides: Partial<TelegramState> = {}): TelegramState {
  return {
    configured: true,
    enabled: true,
    connection: "connected",
    bot: BOT,
    botLink: "https://t.me/canvas_bot",
    lastError: null,
    startedAt: new Date().toISOString(),
    uptimeSeconds: 3725,
    config: {
      enabled: true,
      autoStart: true,
      openAccess: false,
      language: "auto",
      allowedUserIds: [42],
      adminUserIds: [42],
      defaultWorkspace: "/home/agent/workspace",
      maxConcurrentTasks: 2,
      taskTimeoutMinutes: 30,
      hasToken: true,
      tokenUpdatedAt: new Date().toISOString(),
    },
    access: { admins: [42], allowed: [42], openAccess: false },
    stats: {
      commands: 3,
      tasksCreated: 1,
      tasksCompleted: 0,
      tasksFailed: 0,
      activeTasks: 1,
      queuedTasks: 0,
      users: 1,
    },
    tasks: [
      {
        id: "task-1",
        shortId: "abc123",
        userId: 42,
        username: "admin",
        chatId: 42,
        prompt: "أنشئ ملف hello.txt",
        status: "running",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        startedAt: new Date().toISOString(),
        finishedAt: null,
        conversationId: "conv-1",
        lastAction: "writing hello.txt",
        error: null,
        files: [],
        queuePosition: null,
        lang: "ar",
        statusLabel: "Running",
      },
    ],
    logs: [
      {
        timestamp: new Date().toISOString(),
        level: "info",
        message: "Bot connected",
      },
    ],
    support: {
      channel: "https://t.me/channel",
      group: "https://t.me/group",
      facebook: "https://facebook.com/page",
      shamCash: "id",
      email: "support@example.com",
    },
    serverTime: new Date().toISOString(),
    ...overrides,
  };
}

function makeMutations() {
  return {
    saveToken: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true, bot: BOT }),
      isPending: false,
    },
    testToken: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true, bot: BOT }),
      isPending: false,
    },
    connect: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true, bot: BOT }),
      isPending: false,
    },
    disconnect: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true }),
      isPending: false,
    },
    removeToken: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true }),
      isPending: false,
    },
    updateConfig: {
      mutateAsync: vi
        .fn()
        .mockResolvedValue({ ok: true, config: makeState().config }),
      isPending: false,
    },
    createPairingCode: {
      mutateAsync: vi.fn().mockResolvedValue({
        ok: true,
        code: "ABCD1234",
        role: "user",
        expiresAt: new Date().toISOString(),
      }),
      isPending: false,
    },
    cancelTask: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true, task: null }),
      isPending: false,
    },
    retryTask: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true, task: null }),
      isPending: false,
    },
    broadcast: {
      mutateAsync: vi.fn().mockResolvedValue({ ok: true, count: 1 }),
      isPending: false,
    },
  };
}

function mockState(state: TelegramState) {
  vi.mocked(useTelegramState).mockReturnValue({
    data: state,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useTelegramState>);
}

function renderScreen() {
  return render(
    <MemoryRouter>
      <TelegramBotSettings />
    </MemoryRouter>,
  );
}

describe("TelegramBotSettings", () => {
  beforeEach(() => {
    i18nState.language = "en";
    vi.mocked(useActiveBackend).mockReturnValue({
      backend: { kind: "local", id: "local" },
    } as unknown as ReturnType<typeof useActiveBackend>);
    vi.mocked(useTelegramMutations).mockReturnValue(
      makeMutations() as unknown as ReturnType<typeof useTelegramMutations>,
    );
    vi.mocked(useTelegramEventStream).mockImplementation(() => {});
    mockState(makeState());
  });

  it("renders the bot status and never echoes the saved token", () => {
    // Arrange
    const token = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";

    // Act
    renderScreen();

    // Assert
    expect(screen.getByText("@canvas_bot")).toBeInTheDocument();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByTestId("telegram-connection-card")).toBeInTheDocument();
    expect(screen.queryByDisplayValue(token)).not.toBeInTheDocument();
    expect(screen.getByText("writing hello.txt")).toBeInTheDocument();
  });

  it("saves a pasted token and clears the secret field", async () => {
    // Arrange
    const user = userEvent.setup();
    const mutations = makeMutations();
    vi.mocked(useTelegramMutations).mockReturnValue(
      mutations as unknown as ReturnType<typeof useTelegramMutations>,
    );
    renderScreen();
    const token = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";

    // Act
    await user.type(screen.getByTestId("telegram-token-input"), token);
    await user.click(screen.getByRole("button", { name: "Save & connect" }));

    // Assert
    await waitFor(() =>
      expect(mutations.saveToken.mutateAsync).toHaveBeenCalledWith(token),
    );
    expect(screen.getByTestId("telegram-token-input")).toHaveValue("");
  });

  it("saves access IDs and runtime limits as typed values", async () => {
    // Arrange
    const user = userEvent.setup();
    const mutations = makeMutations();
    vi.mocked(useTelegramMutations).mockReturnValue(
      mutations as unknown as ReturnType<typeof useTelegramMutations>,
    );
    renderScreen();

    // Act
    const admins = screen.getByTestId("telegram-admin-ids");
    await user.clear(admins);
    await user.type(admins, "42, 77");
    const allowed = screen.getByTestId("telegram-allowed-ids");
    await user.clear(allowed);
    await user.type(allowed, "42 99");
    await user.click(screen.getByRole("button", { name: "Save access" }));

    await user.clear(screen.getByTestId("telegram-max-concurrent"));
    await user.type(screen.getByTestId("telegram-max-concurrent"), "3");
    await user.click(screen.getByRole("button", { name: "Save runtime" }));

    // Assert
    await waitFor(() =>
      expect(mutations.updateConfig.mutateAsync).toHaveBeenCalledWith({
        adminUserIds: [42, 77],
        allowedUserIds: [42, 99],
        openAccess: false,
      }),
    );
    expect(mutations.updateConfig.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        maxConcurrentTasks: 3,
        taskTimeoutMinutes: 30,
        language: "auto",
        autoStart: true,
        defaultWorkspace: "/home/agent/workspace",
      }),
    );
  });

  it("cancels a running task from the task list", async () => {
    // Arrange
    const user = userEvent.setup();
    const mutations = makeMutations();
    vi.mocked(useTelegramMutations).mockReturnValue(
      mutations as unknown as ReturnType<typeof useTelegramMutations>,
    );
    renderScreen();

    // Act
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Assert
    await waitFor(() =>
      expect(mutations.cancelTask.mutateAsync).toHaveBeenCalledWith("task-1"),
    );
  });

  it("uses Arabic copy when the interface language is Arabic", () => {
    // Arrange
    i18nState.language = "ar";

    // Act
    renderScreen();

    // Assert
    expect(screen.getByText("التحكم بالوصول")).toBeInTheDocument();
    expect(screen.getByText("بيئة تنفيذ المهام")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "حفظ الوصول" }),
    ).toBeInTheDocument();
  });

  it("explains that the bot is local-only on a cloud backend", () => {
    // Arrange
    vi.mocked(useActiveBackend).mockReturnValue({
      backend: { kind: "cloud", id: "cloud" },
    } as unknown as ReturnType<typeof useActiveBackend>);

    // Act
    renderScreen();

    // Assert
    expect(
      screen.getByTestId("telegram-settings-unavailable"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Telegram bot needs a local backend/i),
    ).toBeInTheDocument();
  });
});
