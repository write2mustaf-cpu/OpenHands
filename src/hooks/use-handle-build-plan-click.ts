import { useCallback } from "react";
import { useConversationStore } from "#/stores/conversation-store";
import { useSendMessage } from "#/hooks/use-send-message";
import { createChatMessage } from "#/services/chat-service";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useQuota } from "#/hooks/use-quota";
import { useQuotaCopy } from "#/components/features/settings/quotas/quota-copy";
import {
  commitQuota,
  newQuotaOperationId,
  releaseQuota,
  reserveQuota,
} from "#/services/quota-service";
import { displayErrorToast } from "#/utils/custom-toast-handlers";

/**
 * Custom hook that encapsulates the logic for handling the Build button click.
 * Switches to code mode and sends a prompt to execute the plan.
 *
 * @returns An object containing handleBuildClick function
 */
export const useHandleBuildPlanClick = () => {
  const quotaCopy = useQuotaCopy();
  const quota = useQuota();
  const isBuildAvailable = !quota.ready || quota.build.remaining > 0;
  const { setConversationMode } = useConversationStore();
  const { send } = useSendMessage();
  const { conversationId } = useOptionalConversationId();
  const enqueuePendingMessage = useOptimisticUserMessageStore(
    (state) => state.enqueuePendingMessage,
  );
  const markPendingMessageError = useOptimisticUserMessageStore(
    (state) => state.markPendingMessageError,
  );

  const handleBuildPlanClick = useCallback(
    async (event?: React.MouseEvent<HTMLButtonElement> | KeyboardEvent) => {
      event?.preventDefault();
      event?.stopPropagation();

      if (!isBuildAvailable) {
        displayErrorToast(quotaCopy.buildLimitReached);
        return;
      }

      const operationId = conversationId ? newQuotaOperationId() : null;
      if (operationId) {
        const reservation = await reserveQuota("build", operationId);
        if (!reservation.ok) {
          displayErrorToast(
            reservation.reason === "unavailable"
              ? quotaCopy.quotaUnavailable
              : quotaCopy.buildLimitReached,
          );
          return;
        }
      }

      // Switch to code mode
      setConversationMode("code");

      // Create the build prompt to execute the plan
      const buildPrompt = `Execute the plan based on the .agents_tmp/PLAN.md file.`;

      // Show the prompt as a pending message and send it to the code agent.
      // Skip the pending bubble if we somehow don't have a conversation id —
      // the message still gets sent, just without the optimistic queue entry.
      const timestamp = new Date().toISOString();
      const pendingId = conversationId
        ? enqueuePendingMessage({
            conversationId,
            text: buildPrompt,
            timestamp,
          })
        : null;
      try {
        await send(createChatMessage(buildPrompt, [], [], timestamp));
        if (operationId) {
          await commitQuota("build", operationId).catch(() => undefined);
        }
      } catch (error) {
        if (operationId) {
          await releaseQuota("build", operationId).catch(() => undefined);
        }
        if (!pendingId) return;
        const errorMessage =
          error instanceof Error ? error.message : "Failed to send message";
        markPendingMessageError(pendingId, errorMessage);
      }
    },
    [
      setConversationMode,
      send,
      conversationId,
      enqueuePendingMessage,
      markPendingMessageError,
      isBuildAvailable,
      quotaCopy.buildLimitReached,
    ],
  );

  return { handleBuildPlanClick, isBuildAvailable };
};
