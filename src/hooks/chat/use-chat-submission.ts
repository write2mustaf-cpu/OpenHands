import { useCallback, useRef, useState } from "react";
import {
  clearTextContent,
  clearFileInput,
} from "#/components/features/chat/utils/chat-input.utils";
import { useConversationStore } from "#/stores/conversation-store";
import { displayErrorToast } from "#/utils/custom-toast-handlers";
import { validateFiles } from "#/utils/file-validation";

/**
 * Hook for handling chat message submission
 */
export const useChatSubmission = (
  chatInputRef: React.RefObject<HTMLDivElement | null>,
  fileInputRef: React.RefObject<HTMLInputElement | null>,
  smartResize: () => void,
  onSubmit: (message: string) => void | Promise<void>,
  resetManualResize?: () => void,
) => {
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Send button click handler
  const handleSubmit = useCallback(() => {
    if (submittingRef.current) return;

    const message = chatInputRef.current?.innerText || "";
    const trimmedMessage = message.trim();
    const { images, files } = useConversationStore.getState();
    const hasAttachments = images.length > 0 || files.length > 0;

    if (!trimmedMessage && !hasAttachments) {
      return;
    }

    const validation = validateFiles([...images, ...files]);
    if (!validation.isValid) {
      displayErrorToast(`Error: ${validation.errorMessage}`);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    let submission: void | Promise<void>;
    try {
      submission = onSubmit(message);
    } catch (error) {
      submittingRef.current = false;
      setIsSubmitting(false);
      throw error;
    }

    // Clear the input
    clearTextContent(chatInputRef.current);
    clearFileInput(fileInputRef.current);

    // Reset height and show suggestions again
    smartResize();

    // Reset manual resize state for next message
    resetManualResize?.();

    if (submission && typeof submission.then === "function") {
      // Keep the send control locked until the transport settles, then release
      // it even when the caller reports a failure so the user can retry.
      void Promise.resolve(submission)
        .catch(() => undefined)
        .finally(() => {
          submittingRef.current = false;
          setIsSubmitting(false);
        });
      return;
    }

    submittingRef.current = false;
    setIsSubmitting(false);
  }, [chatInputRef, fileInputRef, smartResize, onSubmit, resetManualResize]);

  // Handle stop button click
  const handleStop = useCallback((onStop?: () => void) => {
    if (onStop) {
      onStop();
    }
  }, []);

  return {
    handleSubmit,
    handleStop,
    isSubmitting,
  };
};
