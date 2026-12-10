import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { isRuntimeUnavailableAfterStartup } from "#/utils/conversation-archive-status";

/**
 * Whether the active conversation's runtime is unavailable, so runtime-backed
 * affordances (chat input, git/panel toggles) are read-only. Covers both a
 * missing (non-resumable) sandbox and an errored one after the startup grace
 * window, so a new conversation is not locked out while it provisions.
 *
 * This is the read-only gate, not the archive predicate: use
 * `isEffectivelyArchivedConversation` for the archived presentation (list
 * visibility, the "Archived" chip, the dimmed title, and the status dot).
 */
export function useIsArchivedConversation() {
  const { data: conversation } = useActiveConversation();
  return isRuntimeUnavailableAfterStartup(
    conversation?.sandbox_status,
    conversation?.created_at,
  );
}
