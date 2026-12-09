import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePreviewSession } from "#/hooks/use-preview-session";
import { usePreviewStore } from "#/stores/preview-store";
import type { PreviewSessionState } from "#/types/preview";

const api = vi.hoisted(() => ({
  ensurePreviewSession: vi.fn(),
  getPreviewSession: vi.fn(),
  reloadPreview: vi.fn(),
  restartPreview: vi.fn(),
  sendPreviewInput: vi.fn(),
}));

vi.mock("#/api/preview-service", () => api);

class MockWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = MockWebSocket.OPEN;
  sent: string[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }
}

const READY_SESSION: PreviewSessionState = {
  id: "conversation-1",
  status: "ready",
  mode: "web",
  projectDir: "/workspace/project/app",
  url: "http://127.0.0.1:3000/",
  error: null,
  logs: [],
  viewport: { width: 390, height: 844 },
  startedAt: Date.now(),
  lastFrameAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  MockWebSocket.instances = [];
  vi.stubGlobal("WebSocket", MockWebSocket);
  window.localStorage.clear();
  usePreviewStore.setState({ openByConversation: {} });
  api.ensurePreviewSession.mockResolvedValue(READY_SESSION);
  api.getPreviewSession.mockResolvedValue(READY_SESSION);
  api.reloadPreview.mockResolvedValue(READY_SESSION);
  api.restartPreview.mockResolvedValue(READY_SESSION);
  api.sendPreviewInput.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("usePreviewSession", () => {
  it("starts a session and streams frames when the panel is open", async () => {
    usePreviewStore.getState().setOpen("conversation-1", true);

    const { result } = renderHook(() =>
      usePreviewSession({
        conversationId: "conversation-1",
        projectDir: "/workspace/project/app",
      }),
    );

    await waitFor(() => expect(result.current.session?.status).toBe("ready"));
    expect(api.ensurePreviewSession).toHaveBeenCalledWith({
      conversationId: "conversation-1",
      projectDir: "/workspace/project/app",
    });
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].url).toBe(
      "ws://localhost:3000/preview/sessions/conversation-1/stream",
    );

    act(() => {
      MockWebSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "frame",
          data: "frame-bytes",
          width: 390,
          height: 844,
          mime: "image/jpeg",
        }),
      } as MessageEvent);
    });

    expect(result.current.frame).toEqual({
      data: "frame-bytes",
      width: 390,
      height: 844,
      mime: "image/jpeg",
    });
  });

  it("waits for the session before opening the socket", async () => {
    let resolveEnsure: (value: PreviewSessionState) => void = () => {};
    api.ensurePreviewSession.mockReturnValue(
      new Promise<PreviewSessionState>((resolve) => {
        resolveEnsure = resolve;
      }),
    );
    usePreviewStore.getState().setOpen("conversation-1", true);

    renderHook(() =>
      usePreviewSession({
        conversationId: "conversation-1",
        projectDir: "/workspace/project/app",
      }),
    );

    await waitFor(() => expect(api.ensurePreviewSession).toHaveBeenCalled());
    expect(MockWebSocket.instances).toHaveLength(0);

    await act(async () => resolveEnsure(READY_SESSION));

    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
  });

  it("forwards an explicit preview mode", async () => {
    usePreviewStore.getState().setOpen("conversation-1", true);

    const { result } = renderHook(() =>
      usePreviewSession({
        conversationId: "conversation-1",
        projectDir: "/workspace/project/app",
        mode: "android",
      }),
    );

    await waitFor(() => expect(result.current.session?.status).toBe("ready"));
    expect(api.ensurePreviewSession).toHaveBeenCalledWith({
      conversationId: "conversation-1",
      projectDir: "/workspace/project/app",
      mode: "android",
    });
  });

  it("does not start a session while the panel is closed", () => {
    renderHook(() =>
      usePreviewSession({
        conversationId: "conversation-1",
        projectDir: "/workspace/project/app",
      }),
    );

    expect(api.ensurePreviewSession).not.toHaveBeenCalled();
    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it("sends pointer input over the open socket", async () => {
    usePreviewStore.getState().setOpen("conversation-1", true);
    const { result } = renderHook(() =>
      usePreviewSession({
        conversationId: "conversation-1",
        projectDir: "/workspace/project/app",
      }),
    );
    await waitFor(() => expect(result.current.session?.status).toBe("ready"));

    result.current.sendInput({ type: "click", x: 12, y: 34 });

    expect(MockWebSocket.instances[0].sent).toEqual([
      JSON.stringify({ type: "input", event: { type: "click", x: 12, y: 34 } }),
    ]);
    expect(api.sendPreviewInput).not.toHaveBeenCalled();
  });

  it("falls back to HTTP input when the socket is not open", async () => {
    usePreviewStore.getState().setOpen("conversation-1", true);
    const { result } = renderHook(() =>
      usePreviewSession({
        conversationId: "conversation-1",
        projectDir: "/workspace/project/app",
      }),
    );
    await waitFor(() => expect(result.current.session?.status).toBe("ready"));
    MockWebSocket.instances[0].readyState = MockWebSocket.CLOSED;

    result.current.sendInput({ type: "key", key: "Enter" });

    await waitFor(() =>
      expect(api.sendPreviewInput).toHaveBeenCalledWith("conversation-1", {
        type: "key",
        key: "Enter",
      }),
    );
  });
});
