import { useCallback, useEffect, useRef, useState } from "react";
import {
  ensurePreviewSession,
  getPreviewSession,
  reloadPreview,
  restartPreview,
  sendPreviewInput,
} from "#/api/preview-service";
import { usePreviewStore } from "#/stores/preview-store";
import type {
  PreviewFrame,
  PreviewInputEvent,
  PreviewMode,
  PreviewServerMessage,
  PreviewSessionState,
} from "#/types/preview";
import { previewStreamUrl } from "#/utils/preview";

const STATUS_POLL_MS = 4_000;
const RECONNECT_MS = 1_500;

export function usePreviewSession({
  conversationId,
  projectDir,
  mode = null,
}: {
  conversationId: string | null;
  projectDir: string | null;
  mode?: PreviewMode | null;
}) {
  const isOpen = usePreviewStore((state) =>
    conversationId ? Boolean(state.openByConversation[conversationId]) : false,
  );
  const toggle = usePreviewStore((state) => state.toggle);
  const [session, setSession] = useState<PreviewSessionState | null>(null);
  const [frame, setFrame] = useState<PreviewFrame | null>(null);
  const [transportError, setTransportError] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const sessionId = session?.id ?? null;

  useEffect(() => {
    if (!isOpen || !conversationId || !projectDir) {
      return undefined;
    }

    setSession(null);
    setFrame(null);
    setTransportError(null);

    let cancelled = false;
    const ensure = async () => {
      try {
        const next = await ensurePreviewSession({
          conversationId,
          projectDir,
          ...(mode ? { mode } : {}),
        });
        if (cancelled) return;
        setSession(next);
        setTransportError(null);
      } catch (error) {
        if (cancelled) return;
        setTransportError(
          error instanceof Error ? error.message : String(error),
        );
      }
    };
    const poll = async () => {
      try {
        const next = await getPreviewSession(conversationId);
        if (cancelled) return;
        setSession(next);
        setTransportError(null);
      } catch {
        // Keep the last known state; the WebSocket or the next ensure call
        // will recover once the service is reachable.
      }
    };

    void ensure();
    const timer = window.setInterval(() => {
      void poll();
    }, STATUS_POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [conversationId, projectDir, isOpen, mode]);

  useEffect(() => {
    if (!isOpen || !conversationId || !sessionId) {
      socketRef.current?.close();
      socketRef.current = null;
      return undefined;
    }

    let disposed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (disposed) return;
      const socket = new WebSocket(previewStreamUrl(conversationId));
      socketRef.current = socket;
      socket.onmessage = (event) => {
        let message: PreviewServerMessage;
        try {
          message = JSON.parse(event.data as string) as PreviewServerMessage;
        } catch {
          return;
        }
        if (message.type === "state") {
          setSession(message.state);
        } else if (message.type === "frame") {
          setFrame({
            data: message.data,
            width: message.width,
            height: message.height,
            mime: message.mime,
          });
        } else if (message.type === "log") {
          setSession((current) =>
            current
              ? { ...current, logs: [...current.logs, message.line].slice(-30) }
              : current,
          );
        }
      };
      socket.onclose = () => {
        if (socketRef.current === socket) socketRef.current = null;
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, RECONNECT_MS);
        }
      };
      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [conversationId, isOpen, sessionId]);

  const sendInput = useCallback(
    (event: PreviewInputEvent) => {
      if (!conversationId) return;
      const socket = socketRef.current;
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "input", event }));
        return;
      }
      void sendPreviewInput(conversationId, event).catch((error) => {
        setTransportError(
          error instanceof Error ? error.message : String(error),
        );
      });
    },
    [conversationId],
  );

  const reload = useCallback(async () => {
    if (!conversationId) return;
    try {
      setSession(await reloadPreview(conversationId));
      setTransportError(null);
    } catch (error) {
      setTransportError(error instanceof Error ? error.message : String(error));
    }
  }, [conversationId]);

  const restart = useCallback(async () => {
    if (!conversationId) return;
    setFrame(null);
    try {
      setSession(await restartPreview(conversationId));
      setTransportError(null);
    } catch (error) {
      setTransportError(error instanceof Error ? error.message : String(error));
    }
  }, [conversationId]);

  return {
    isOpen,
    toggle: () => {
      if (conversationId) toggle(conversationId);
    },
    session,
    frame,
    sendInput,
    reload,
    restart,
    transportError,
  };
}
