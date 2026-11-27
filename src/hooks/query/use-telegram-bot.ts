import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import TelegramService from "#/api/telegram-service/telegram-service.api";
import type { TelegramConfigPatch } from "#/api/telegram-service/telegram-service.types";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { TELEGRAM_QUERY_KEYS } from "./query-keys";

const STREAM_RETRY_MS = 5000;

/**
 * The Telegram sidecar only exists on a local backend. Cloud backends return
 * 404 for /api/telegram, so the query stays disabled there instead of showing a
 * permanent error card.
 */
export function useTelegramState() {
  const { backend } = useActiveBackend();
  const isLocal = backend.kind === "local";
  return useQuery({
    queryKey: TELEGRAM_QUERY_KEYS.state(backend.id),
    queryFn: ({ signal }) => TelegramService.getState(signal),
    enabled: isLocal,
    retry: false,
    refetchInterval: isLocal ? 5000 : false,
    staleTime: 2000,
  });
}

export function useTelegramMutations() {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: TELEGRAM_QUERY_KEYS.all });

  const saveToken = useMutation({
    mutationFn: (token: string) => TelegramService.saveToken(token),
    onSuccess: invalidate,
  });
  const testToken = useMutation({
    mutationFn: (token?: string) => TelegramService.testToken(token),
  });
  const connect = useMutation({
    mutationFn: () => TelegramService.connect(),
    onSuccess: invalidate,
  });
  const disconnect = useMutation({
    mutationFn: () => TelegramService.disconnect(),
    onSuccess: invalidate,
  });
  const removeToken = useMutation({
    mutationFn: () => TelegramService.removeToken(),
    onSuccess: invalidate,
  });
  const updateConfig = useMutation({
    mutationFn: (patch: TelegramConfigPatch) =>
      TelegramService.updateConfig(patch),
    onSuccess: invalidate,
  });
  const createPairingCode = useMutation({
    mutationFn: (role: "user" | "admin") =>
      TelegramService.createPairingCode(role),
  });
  const cancelTask = useMutation({
    mutationFn: (id: string) => TelegramService.cancelTask(id),
    onSuccess: invalidate,
  });
  const retryTask = useMutation({
    mutationFn: (id: string) => TelegramService.retryTask(id),
    onSuccess: invalidate,
  });
  const broadcast = useMutation({
    mutationFn: (text: string) => TelegramService.broadcast(text),
  });

  return {
    saveToken,
    testToken,
    connect,
    disconnect,
    removeToken,
    updateConfig,
    createPairingCode,
    cancelTask,
    retryTask,
    broadcast,
  };
}

/**
 * Live updates over SSE, with the query's 5 s refetch as the fallback. A ticket
 * is minted per connection because EventSource cannot send the session header.
 */
export function useTelegramEventStream(enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return undefined;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let invalidateTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const invalidate = () => {
      if (invalidateTimer) clearTimeout(invalidateTimer);
      invalidateTimer = setTimeout(() => {
        void queryClient.invalidateQueries({
          queryKey: TELEGRAM_QUERY_KEYS.all,
        });
      }, 300);
    };

    const connect = async () => {
      if (cancelled) return;
      try {
        const ticket = await TelegramService.createStreamTicket();
        const url = TelegramService.getStreamUrl(ticket.ticket);
        if (!url || cancelled) return;
        source = new EventSource(url);
        source.addEventListener("state", invalidate);
        source.onerror = () => {
          source?.close();
          source = null;
          if (!cancelled) {
            timer = setTimeout(() => void connect(), STREAM_RETRY_MS);
          }
        };
      } catch {
        if (!cancelled) {
          timer = setTimeout(() => void connect(), STREAM_RETRY_MS);
        }
      }
    };

    void connect();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (invalidateTimer) clearTimeout(invalidateTimer);
      source?.close();
    };
  }, [enabled, queryClient]);
}
