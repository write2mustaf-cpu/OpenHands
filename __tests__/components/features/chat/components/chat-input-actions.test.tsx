import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ActiveBackendProvider } from "#/contexts/active-backend-context";
import {
  __resetActiveStoreForTests,
  setActiveSelection,
  setRegisteredBackends,
} from "#/api/backend-registry/active-store";
import type { Backend } from "#/api/backend-registry/types";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { I18nKey } from "#/i18n/declaration";
import {
  AGENT_BUILD_PROMPT,
  AGENT_REVIEW_PROMPT,
  AGENT_TEST_PROMPT,
} from "#/utils/chat-command-prompts";

const useActiveConversationMock = vi.fn<() => { data: unknown }>(() => ({
  data: undefined,
}));

vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => useActiveConversationMock(),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", exists: () => false },
  }),
}));

vi.mock("#/components/features/chat/git-control-bar", () => ({
  GitControlBar: () => <div data-testid="git-control-bar-stub" />,
}));

const dictationMock = vi.hoisted(() => ({
  status: "idle",
  isSupported: false,
  toggle: vi.fn(),
}));

vi.mock("#/hooks/chat/use-dictation", () => ({
  useDictation: () => dictationMock,
}));

const settingsEngine = vi.hoisted(() => ({
  get: vi.fn(() => "openhands-neutral"),
  set: vi.fn(async () => ({ status: "updated" })),
}));
vi.mock("#/hooks/use-settings-engine", () => ({
  useSettingsEngine: () => settingsEngine,
}));

const projectsEnabledMock = vi.hoisted(() => ({ value: false }));
vi.mock("#/hooks/query/use-projects", () => ({
  useProjectsEnabled: () => projectsEnabledMock.value,
}));

const listAgentProfilesMock = vi.fn();
vi.mock("#/api/agent-profiles-service/agent-profiles-service.api", () => ({
  default: {
    listProfiles: (...args: unknown[]) => listAgentProfilesMock(...args),
    getProfile: vi.fn(),
    saveProfile: vi.fn(),
    activateProfile: vi.fn(),
  },
  WELL_KNOWN_DEFAULT_AGENT_PROFILE_NAME: "default",
}));

vi.mock("#/hooks/mutation/conversation-mutation-utils", () => ({
  pauseConversation: vi.fn(),
  resumeConversation: vi.fn(),
  askAgent: vi.fn(),
  updateConversationExecutionStatusInCache: vi.fn(),
  invalidateConversationQueries: vi.fn(),
}));

import { ChatInputActions } from "#/components/features/chat/components/chat-input-actions";
import { runConversationCommand } from "#/services/conversation-commands";

const cloudBackend: Backend = {
  id: "prod",
  name: "Production",
  host: "https://app.all-hands.dev",
  apiKey: "bearer-token",
  kind: "cloud",
};

const openMenu = () =>
  fireEvent.click(screen.getByTestId("conversation-command-menu-trigger"));

describe("ChatInputActions command menu", () => {
  beforeEach(() => {
    useActiveConversationMock.mockReset();
    useActiveConversationMock.mockReturnValue({ data: undefined });
    listAgentProfilesMock.mockReset();
    listAgentProfilesMock.mockResolvedValue({
      profiles: [{ id: "p1", name: "default", agent_kind: "openhands" }],
      active_agent_profile_id: "p1",
    });
    dictationMock.status = "idle";
    dictationMock.isSupported = false;
    dictationMock.toggle.mockReset();
  });

  afterEach(() => {
    window.localStorage.clear();
    __resetActiveStoreForTests();
  });

  it("keeps only the menu trigger and the send button visible", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);

    expect(
      screen.getByTestId("conversation-command-menu-trigger"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("submit-button")).toBeInTheDocument();
    expect(screen.queryByTestId("chat-plus-button")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("chat-input-llm-model"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("llm-profile-picker-stub"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("change-agent-button-stub"),
    ).not.toBeInTheDocument();
  });

  it("opens a searchable menu with grouped commands", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);

    openMenu();

    expect(screen.getByTestId("conversation-command-menu")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.getByText("CHAT_COMMANDS$GROUP_BUILD")).toBeInTheDocument();
    expect(
      screen.getByTestId("conversation-command-build-project"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("conversation-command-open-settings"),
    ).toBeInTheDocument();
  });

  it("shows repository commands only when Projects is enabled", () => {
    projectsEnabledMock.value = true;
    try {
      renderWithProviders(<ChatInputActions disabled={false} />);
      openMenu();

      expect(
        screen.getByTestId("conversation-command-open-project"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("conversation-command-repository-fusion"),
      ).toBeInTheDocument();
      expect(screen.getByText("Repository fusion")).toBeInTheDocument();
    } finally {
      projectsEnabledMock.value = false;
    }
  });

  it("filters commands by their label and keywords", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);
    openMenu();

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "tests" },
    });

    expect(
      screen.getByTestId("conversation-command-run-tests"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("conversation-command-open-settings"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("CHAT_COMMANDS$EMPTY")).not.toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);
    openMenu();

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "zzzz" },
    });

    expect(screen.getByText("CHAT_COMMANDS$EMPTY")).toBeInTheDocument();
  });

  it("sends the build prompt without touching the composer", () => {
    const onSendPrompt = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onSendPrompt={onSendPrompt} />,
    );
    openMenu();

    fireEvent.click(screen.getByTestId("conversation-command-build-project"));

    expect(onSendPrompt).toHaveBeenCalledWith(AGENT_BUILD_PROMPT);
    expect(
      screen.queryByTestId("conversation-command-menu"),
    ).not.toBeInTheDocument();
  });

  it("sends the review prompt", () => {
    const onSendPrompt = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onSendPrompt={onSendPrompt} />,
    );
    openMenu();

    fireEvent.click(screen.getByTestId("conversation-command-review-code"));

    expect(onSendPrompt).toHaveBeenCalledWith(AGENT_REVIEW_PROMPT);
  });

  it("opens the file picker from the attach command", () => {
    const onAddFileClick = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onAddFileClick={onAddFileClick} />,
    );
    openMenu();

    fireEvent.click(screen.getByTestId("conversation-command-attach-files"));

    expect(onAddFileClick).toHaveBeenCalledTimes(1);
  });

  it("runs the highlighted command with the keyboard and closes on Escape", () => {
    const onSendPrompt = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onSendPrompt={onSendPrompt} />,
    );

    openMenu();
    const search = screen.getByRole("combobox");
    fireEvent.change(search, { target: { value: "tests" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(onSendPrompt).toHaveBeenCalledWith(AGENT_TEST_PROMPT);
    expect(
      screen.queryByTestId("conversation-command-menu"),
    ).not.toBeInTheDocument();

    openMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByTestId("conversation-command-menu"),
    ).not.toBeInTheDocument();
  });

  it("inserts the settings command into the composer", () => {
    const onInsertText = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onInsertText={onInsertText} />,
    );

    openMenu();
    fireEvent.click(
      screen.getByTestId("conversation-command-settings-commands"),
    );

    expect(onInsertText).toHaveBeenCalledWith("/settings ");
  });

  it("toggles the theme through the settings engine", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);
    openMenu();

    fireEvent.click(screen.getByTestId("conversation-command-toggle-theme"));

    expect(settingsEngine.set).toHaveBeenCalledWith("theme", "light-plus", {
      confirm: true,
    });
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    renderWithProviders(<ChatInputActions disabled={false} />);
    openMenu();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() =>
      expect(
        screen.queryByTestId("conversation-command-menu"),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByTestId("conversation-command-menu-trigger"),
    ).toHaveFocus();
  });

  it("offers the agent profile command only before a conversation starts", async () => {
    renderWithProviders(<ChatInputActions disabled={false} />, {
      navigation: { conversationId: null },
    });

    openMenu();

    await waitFor(() =>
      expect(
        screen.getByTestId("conversation-command-agent-profile"),
      ).toBeInTheDocument(),
    );
  });

  it("hides the agent profile command once the conversation has started", async () => {
    useActiveConversationMock.mockReturnValue({
      data: {
        conversation_id: "c1",
        execution_status: ExecutionStatus.IDLE,
      },
    });
    renderWithProviders(
      <ChatInputActions disabled={false} hasStartedConversation />,
      { navigation: { conversationId: "c1" } },
    );

    openMenu();

    await waitFor(() => expect(listAgentProfilesMock).toHaveBeenCalled());
    expect(
      screen.queryByTestId("conversation-command-agent-profile"),
    ).not.toBeInTheDocument();
  });

  it("shows code and plan mode commands only on a cloud backend", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);
    openMenu();
    expect(
      screen.queryByTestId("conversation-command-plan-mode"),
    ).not.toBeInTheDocument();
  });

  it("shows code and plan mode commands on a cloud backend", () => {
    setRegisteredBackends([cloudBackend]);
    setActiveSelection({ backendId: cloudBackend.id });

    renderWithProviders(
      <ActiveBackendProvider>
        <ChatInputActions disabled={false} />
      </ActiveBackendProvider>,
    );
    openMenu();

    expect(
      screen.getByTestId("conversation-command-code-mode"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("conversation-command-plan-mode"),
    ).toBeInTheDocument();
  });

  it("replaces the send button with stop while the agent runs", () => {
    useActiveConversationMock.mockReturnValue({
      data: {
        conversation_id: "c1",
        execution_status: ExecutionStatus.RUNNING,
      },
    });
    renderWithProviders(<ChatInputActions disabled={false} />, {
      navigation: { conversationId: "c1" },
    });

    expect(screen.getByTestId("stop-button")).toBeInTheDocument();
    expect(screen.queryByTestId("submit-button")).not.toBeInTheDocument();
    expect(screen.getByTestId("stop-button")).toHaveAccessibleName(
      I18nKey.BUTTON$STOP,
    );
  });

  it("keeps repository controls inside the menu", () => {
    useActiveConversationMock.mockReturnValue({
      data: {
        conversation_id: "c1",
        execution_status: ExecutionStatus.IDLE,
      },
    });
    renderWithProviders(<ChatInputActions disabled={false} />, {
      navigation: { conversationId: "c1" },
    });

    expect(
      screen.queryByTestId("git-control-bar-stub"),
    ).not.toBeInTheDocument();
    openMenu();
    expect(screen.getByTestId("git-control-bar-stub")).toBeInTheDocument();
  });

  it("renders only the ⋮ trigger and the send slot beside the input", () => {
    renderWithProviders(<ChatInputActions disabled={false} />);

    expect(
      screen.getByTestId("conversation-command-menu-trigger"),
    ).toHaveAccessibleName(I18nKey.CHAT_INTERFACE$MORE_INPUT_ACTIONS);
    expect(
      screen.queryByTestId("chat-dictation-button"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("context-window-meter"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("submit-button")).toBeInTheDocument();
  });

  it("moves dictation into the menu when speech input is available", () => {
    dictationMock.isSupported = true;
    const onDictationTranscript = vi.fn();
    renderWithProviders(
      <ChatInputActions
        disabled={false}
        onDictationTranscript={onDictationTranscript}
      />,
    );

    openMenu();
    fireEvent.click(screen.getByTestId("conversation-command-dictation"));

    expect(dictationMock.toggle).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId("conversation-command-menu"),
    ).not.toBeInTheDocument();
  });

  it("lets the agent run an invocable menu command without a click", () => {
    const onSendPrompt = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onSendPrompt={onSendPrompt} />,
    );

    expect(runConversationCommand("build-project")).toBe(true);
    expect(onSendPrompt).toHaveBeenCalledWith(AGENT_BUILD_PROMPT);
  });

  it("refuses agent runs for user-gesture commands and unknown ids", () => {
    const onAddFileClick = vi.fn();
    renderWithProviders(
      <ChatInputActions disabled={false} onAddFileClick={onAddFileClick} />,
    );

    expect(runConversationCommand("attach-files")).toBe(false);
    expect(runConversationCommand("not-a-command")).toBe(false);
    expect(onAddFileClick).not.toHaveBeenCalled();
  });
});
