import { useCallback } from "react";
import { useConversationWebSocket } from "#/contexts/conversation-websocket-context";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { MessageContent } from "#/api/conversation-service/agent-server-conversation-service.types";
import ConversationService from "#/api/conversation-service/conversation-service.api";
import { useAgentMemoryStore } from "#/stores/agent-memory-store";
import {
  activeManagedSkillsForConversation,
  useManagedSkillsStore,
} from "#/stores/managed-skills-store";
import {
  buildAgentMemoryContext,
  buildAgentMemoryRevocation,
  stripAgentMemoryContext,
} from "#/utils/agent-memory-context";
import {
  buildManagedSkillsContext,
  buildManagedSkillsRevocation,
  stripManagedSkillsContext,
} from "#/utils/managed-skills";
import { planAutoSkill } from "#/utils/auto-skills";
import {
  buildPreviewAgentContext,
  resolvePreviewProjectDir,
} from "#/utils/preview";

interface SendResult {
  queued: boolean; // true if message was queued for later delivery
}

/**
 * Sends user messages through the active conversation WebSocket.
 */
export function useSendMessage() {
  // Optional: this hook is reachable from the home-page chat input shell.
  // Outside a conversation route, `conversationContext` is null anyway so
  // `send` is a no-op that returns `{ queued: false }`.
  const { conversationId } = useOptionalConversationId();

  // Get agent-server context (null outside a conversation provider)
  const conversationContext = useConversationWebSocket();

  const send = useCallback(
    async (event: Record<string, unknown>): Promise<SendResult> => {
      if (conversationContext) {
        // Convert chat input payloads to agent-server message content.
        const { action, args } = event as {
          action: string;
          args?: {
            content?: string;
            image_urls?: string[];
            file_urls?: string[];
            timestamp?: string;
          };
        };

        if (action === "message" && args?.content) {
          const memoryState = useAgentMemoryStore.getState();
          const conversation = ConversationService.getCurrentConversation();
          const workingDir =
            conversation?.workspace?.working_dir ??
            conversation?.selected_workspace ??
            undefined;
          const syncedRevision = conversationId
            ? (memoryState.conversationRevisions[conversationId]?.revision ??
              null)
            : null;
          // Carry the memory block on every message, not only after a revision
          // change: a long conversation can condense away the message that held
          // the previous block, leaving the agent without memory mid-task.
          const memory = memoryState.settings.enabled
            ? buildAgentMemoryContext({
                memories: memoryState.memories,
                revision: memoryState.revision,
                query: args.content,
                workingDir,
                conversationId,
              })
            : null;
          const needsRevocation =
            !memory?.text &&
            syncedRevision !== null &&
            syncedRevision !== memoryState.revision;
          const userContent = stripManagedSkillsContext(
            stripAgentMemoryContext(args.content),
          );
          let text = userContent;
          let memoryInjected = false;

          if (memory?.text) {
            text = `${text}\n\n${memory.text}`;
            memoryInjected = true;
          } else if (needsRevocation) {
            text = `${text}\n\n${buildAgentMemoryRevocation(
              memoryState.revision,
            )}`;
            memoryInjected = true;
          }

          const autoState = useManagedSkillsStore.getState();
          if (autoState.autoConfig.enabled) {
            const autoPlan = planAutoSkill(userContent, autoState.skills, {
              maxGenerated: autoState.autoConfig.maxGenerated,
            });
            if (
              autoPlan.match &&
              !autoPlan.match.skill.enabled &&
              autoState.autoConfig.enableMatches &&
              conversationId
            ) {
              autoState.setConversationSkill(
                conversationId,
                autoPlan.match.skill.id,
                true,
              );
            } else if (
              autoPlan.suggestion &&
              autoState.autoConfig.createMissing
            ) {
              autoState.addSkill(autoPlan.suggestion);
            }
          }

          const skillState = useManagedSkillsStore.getState();
          const activeSkills = activeManagedSkillsForConversation(
            skillState,
            conversationId,
          );
          const skillsContext = buildManagedSkillsContext({
            skills: activeSkills,
            revision: skillState.revision,
            query: args.content,
            assumeActive: true,
          });
          const lastRun = conversationId
            ? skillState.lastRunByConversation[conversationId]
            : undefined;
          const needsSkillsRevocation =
            !skillsContext.text && Boolean(lastRun?.skillIds.length);

          if (skillsContext.text) {
            text = `${text}\n\n${skillsContext.text}`;
          } else if (needsSkillsRevocation) {
            text = `${text}\n\n${buildManagedSkillsRevocation(
              skillState.revision,
            )}`;
          }

          const previewProjectDir = resolvePreviewProjectDir({
            workingDir: conversation?.workspace?.working_dir,
            selectedWorkspace: conversation?.selected_workspace,
            selectedRepository: conversation?.selected_repository,
          });
          if (conversationId && previewProjectDir) {
            text = `${text}\n\n${buildPreviewAgentContext({
              conversationId,
              projectDir: previewProjectDir,
            })}`;
          }

          // Build agent-server message content array
          const content: Array<MessageContent> = [
            {
              type: "text",
              text,
            },
          ];

          // Add images if present - using SDK's ImageContent format
          if (args.image_urls && args.image_urls.length > 0) {
            content.push({
              type: "image",
              image_urls: args.image_urls,
            });
          }

          // Send via WebSocket context (uses correct host/port)
          const result = await conversationContext.sendMessage({
            role: "user",
            content,
          });
          if (memoryInjected && conversationId) {
            useAgentMemoryStore
              .getState()
              .markConversationSynced(conversationId, memoryState.revision);
          }
          if (skillsContext.includedIds.length > 0) {
            useManagedSkillsStore
              .getState()
              .recordUsage(
                skillsContext.includedIds,
                conversationId,
                args.content,
              );
          } else if (needsSkillsRevocation && conversationId) {
            useManagedSkillsStore.getState().clearLastRun(conversationId);
          }
          return result;
        }
        return { queued: false };
      }
      return { queued: false };
    },
    [conversationContext, conversationId],
  );

  return { send };
}
