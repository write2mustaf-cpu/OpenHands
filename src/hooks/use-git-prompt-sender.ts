import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useOptionalScrollContext } from "#/context/scroll-context";
import { useSendMessage } from "#/hooks/use-send-message";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { I18nKey } from "#/i18n/declaration";

/**
 * Sends an agent prompt from a menu or other non-composer surface. The
 * optimistic bubble and scroll match a composer submission, so Git actions
 * behave the same whether they start in the input or in the conversation menu.
 */
export function useGitPromptSender() {
  const { t } = useTranslation("openhands");
  const { conversationId } = useOptionalConversationId();
  const { send } = useSendMessage();
  const scrollContext = useOptionalScrollContext();
  const enqueuePendingMessage = useOptimisticUserMessageStore(
    (state) => state.enqueuePendingMessage,
  );
  const markPendingMessageError = useOptimisticUserMessageStore(
    (state) => state.markPendingMessageError,
  );

  return useCallback(
    (prompt: string) => {
      if (!conversationId) return;

      const timestamp = new Date().toISOString();
      const pendingId = enqueuePendingMessage({
        conversationId,
        text: prompt,
        content: prompt,
        timestamp,
      });
      scrollContext?.scrollDomToBottom();

      Promise.resolve(
        send({
          action: "message",
          args: { content: prompt, timestamp },
        }),
      ).catch((error) => {
        markPendingMessageError(
          pendingId,
          error instanceof Error
            ? error.message
            : t(I18nKey.CHAT_INTERFACE$FAILED_TO_SEND_MESSAGE),
        );
      });
    },
    [
      conversationId,
      enqueuePendingMessage,
      markPendingMessageError,
      scrollContext,
      send,
      t,
    ],
  );
}
