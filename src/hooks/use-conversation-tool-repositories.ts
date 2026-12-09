import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import {
  getStoredConversationMetadata,
  mergeStoredConversationMetadata,
} from "#/api/conversation-metadata-store";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import type { ToolRepositorySpec } from "#/types/tool-repositories";
import {
  buildToolRepositoryTags,
  TOOL_REPOSITORY_TAG_KEYS,
} from "#/utils/tool-repositories";

/**
 * Owns the conversation's tool-repository list. Status/index updates are
 * local-only; saving the list also mirrors compact coordinates into server
 * tags so another browser can hydrate it.
 */
export function useConversationToolRepositories() {
  const queryClient = useQueryClient();
  const { data: conversation } = useActiveConversation();
  const conversationId = conversation?.id;
  const fromConversation = conversation?.tool_repositories ?? [];
  const [repositories, setRepositories] =
    React.useState<ToolRepositorySpec[]>(fromConversation);
  const lastConversationId = React.useRef(conversationId);

  React.useEffect(() => {
    if (lastConversationId.current !== conversationId) {
      lastConversationId.current = conversationId;
      setRepositories(fromConversation);
      return;
    }
    // Hydrate a late-arriving tag/list without clobbering a newer local edit.
    if (fromConversation.length > 0 && repositories.length === 0) {
      setRepositories(fromConversation);
    }
  }, [conversationId, fromConversation, repositories.length]);

  const updateLocal = React.useCallback(
    (id: string, patch: Partial<ToolRepositorySpec>) => {
      setRepositories((current) => {
        const next = current.map((repository) =>
          repository.id === id ? { ...repository, ...patch } : repository,
        );
        if (conversationId) {
          mergeStoredConversationMetadata(conversationId, {
            tool_repositories: next,
          });
        }
        return next;
      });
    },
    [conversationId],
  );

  const save = React.useCallback(
    async (next: ToolRepositorySpec[]) => {
      setRepositories(next);
      if (!conversationId) return;
      mergeStoredConversationMetadata(conversationId, {
        tool_repositories: next,
      });
      const currentTags = conversation?.tags ?? null;
      const tags = { ...(currentTags ?? {}) };
      TOOL_REPOSITORY_TAG_KEYS.forEach((key) => delete tags[key]);
      Object.assign(tags, buildToolRepositoryTags(next));
      try {
        await AgentServerConversationService.replaceConversationTags(
          conversationId,
          currentTags,
          tags,
        );
        await queryClient.invalidateQueries({
          queryKey: ["user", "conversation", conversationId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["user", "conversations"],
        });
      } catch {
        // The local metadata still carries the list; a later save retries.
      }
    },
    [conversation?.tags, conversationId, queryClient],
  );

  const stored = conversationId
    ? getStoredConversationMetadata(conversationId)?.tool_repositories
    : null;

  return {
    repositories:
      repositories.length > 0 ? repositories : (stored ?? fromConversation),
    updateLocal,
    save,
    conversationId,
    conversation,
  };
}
