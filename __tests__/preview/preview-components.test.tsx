import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewPanel } from "#/components/features/preview/preview-panel";
import { PreviewToggle } from "#/components/features/preview/preview-toggle";
import { usePreviewStore } from "#/stores/preview-store";
import type { PreviewSessionState } from "#/types/preview";

const usePreviewSessionMock = vi.fn();

vi.mock("#/hooks/use-preview-session", () => ({
  usePreviewSession: (...args: unknown[]) => usePreviewSessionMock(...args),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const READY_SESSION: PreviewSessionState = {
  id: "conversation-1",
  status: "ready",
  mode: "web",
  projectDir: "/workspace/project/app",
  url: "http://127.0.0.1:3000/",
  error: null,
  logs: ["ready"],
  viewport: { width: 390, height: 844 },
  startedAt: Date.now(),
  lastFrameAt: Date.now(),
};

function mockSession(overrides: Record<string, unknown> = {}) {
  usePreviewSessionMock.mockReturnValue({
    isOpen: true,
    session: READY_SESSION,
    frame: {
      data: "frame-data",
      width: 390,
      height: 844,
      mime: "image/jpeg",
    },
    sendInput: vi.fn(),
    reload: vi.fn(),
    restart: vi.fn(),
    transportError: null,
    toggle: vi.fn(),
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  usePreviewStore.setState({ openByConversation: {} });
  mockSession();
});

describe("PreviewPanel", () => {
  it("renders nothing when the panel is closed", () => {
    mockSession({ isOpen: false });
    const { container } = render(
      <PreviewPanel conversationId="conversation-1" projectDir="/app" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the live frame and reloads or restarts on demand", async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    const restart = vi.fn().mockResolvedValue(undefined);
    mockSession({ reload, restart });

    render(<PreviewPanel conversationId="conversation-1" projectDir="/app" />);

    expect(screen.getByTestId("preview-status")).toHaveTextContent(
      "PREVIEW$STATUS_READY",
    );
    expect(screen.getByTestId("preview-frame")).toHaveAttribute(
      "src",
      "data:image/jpeg;base64,frame-data",
    );
    expect(screen.getByTestId("preview-open-external")).toHaveAttribute(
      "href",
      "http://127.0.0.1:3000/",
    );

    const user = userEvent.setup();
    await user.click(screen.getByTestId("preview-reload"));
    await user.click(screen.getByTestId("preview-restart"));
    expect(reload).toHaveBeenCalledOnce();
    expect(restart).toHaveBeenCalledOnce();
  });

  it("switches between web and Android preview modes", async () => {
    render(<PreviewPanel conversationId="conversation-1" projectDir="/app" />);

    const user = userEvent.setup();
    await user.click(screen.getByTestId("preview-mode-toggle"));

    expect(usePreviewSessionMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: "android" }),
    );
  });

  it("shows a recoverable error and retries the session", async () => {
    const restart = vi.fn().mockResolvedValue(undefined);
    mockSession({
      session: {
        ...READY_SESSION,
        status: "error",
        url: null,
        error: { code: "apk_missing", message: "لم يتم العثور على APK." },
        logs: ["لم يتم العثور على APK."],
      },
      restart,
    });

    render(<PreviewPanel conversationId="conversation-1" projectDir="/app" />);

    const error = screen.getByTestId("preview-error");
    expect(error).toHaveTextContent("لم يتم العثور على APK.");
    const user = userEvent.setup();
    await user.click(
      within(error).getByRole("button", { name: "PREVIEW$RETRY" }),
    );
    expect(restart).toHaveBeenCalledOnce();
  });
});

describe("PreviewToggle", () => {
  it("is hidden without a previewable workspace", () => {
    const { container } = render(
      <PreviewToggle conversationId="conversation-1" enabled={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("toggles the panel and exposes its pressed state", async () => {
    render(<PreviewToggle conversationId="conversation-1" enabled />);
    const button = screen.getByTestId("preview-toggle");
    expect(button).toHaveAttribute("aria-pressed", "false");

    const user = userEvent.setup();
    await user.click(button);

    expect(
      usePreviewStore.getState().openByConversation["conversation-1"],
    ).toBe(true);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
});
