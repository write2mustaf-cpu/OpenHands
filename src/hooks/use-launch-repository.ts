import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useConversationId } from "#/hooks/use-conversation-id";
import { useHomeStore } from "#/stores/home-store";
import { useUpdateConversationRepository } from "#/hooks/mutation/use-update-conversation-repository";
import { useUnifiedWebSocketStatus } from "#/hooks/use-unified-websocket-status";
import { useSendMessage } from "#/hooks/use-send-message";
import { useOptionalScrollContext } from "#/context/scroll-context";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { displayErrorToast } from "#/utils/custom-toast-handlers";
import { I18nKey } from "#/i18n/declaration";
import type { Branch, GitRepository } from "#/types/git";

/**
 * Updates conversation repository metadata and asks the agent to clone the
 * selected repository/branch. Shared by every repository picker so the clone
 * prompt and its optimistic bubble stay identical.
 */
export function useLaunchRepository() {
  const { t } = useTranslation("openhands");
  const { conversationId } = useConversationId();
  const { addRecentRepository } = useHomeStore();
  const { mutate: updateRepository } = useUpdateConversationRepository();
  const webSocketStatus = useUnifiedWebSocketStatus();
  const { send } = useSendMessage();
  const scrollContext = useOptionalScrollContext();
  const enqueuePendingMessage = useOptimisticUserMessageStore(
    (state) => state.enqueuePendingMessage,
  );
  const markPendingMessageError = useOptimisticUserMessageStore(
    (state) => state.markPendingMessageError,
  );

  const webSocketStatusRef = useRef(webSocketStatus);
  useEffect(() => {
    webSocketStatusRef.current = webSocketStatus;
  }, [webSocketStatus]);

  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  return useCallback(
    (repository: GitRepository, branch: Branch) => {
      if (!conversationId) return;

      addRecentRepository(repository);
      updateRepository(
        {
          conversationId,
          repository: repository.full_name,
          branch: branch.name,
          gitProvider: repository.git_provider,
          gitProviderId: repository.git_provider_id,
        },
        {
          onSuccess: () => {
            if (webSocketStatusRef.current !== "OPEN") {
              displayErrorToast(
                t(I18nKey.CONVERSATION$CLONE_COMMAND_FAILED_DISCONNECTED),
              );
              return;
            }

            const providerName =
              repository.git_provider.charAt(0).toUpperCase() +
              repository.git_provider.slice(1);
            const clonePrompt = `Clone ${repository.full_name} from ${providerName} and checkout branch ${branch.name}.`;
            const pendingId = enqueuePendingMessage({
              conversationId,
              text: clonePrompt,
              content: clonePrompt,
            });
            scrollContext?.scrollDomToBottom();

            Promise.resolve(
              sendRef.current({
                action: "message",
                args: {
                  content: clonePrompt,
                  timestamp: new Date().toISOString(),
                },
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
        },
      );
    },
    [
      addRecentRepository,
      conversationId,
      enqueuePendingMessage,
      markPendingMessageError,
      scrollContext,
      t,
      updateRepository,
    ],
  );
}
