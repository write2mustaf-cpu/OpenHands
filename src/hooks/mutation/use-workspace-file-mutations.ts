import { useMutation, useQueryClient } from "@tanstack/react-query";

import AgentServerRuntimeService from "#/api/runtime-service/agent-server-runtime-service";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useWorkspaceMutationCounter } from "#/stores/use-workspace-mutation-counter";
import { displayErrorToast } from "#/utils/custom-toast-handlers";
import { toAbsoluteWorkspacePath } from "#/utils/workspace-absolute-path";

function useWorkspaceOperationContext() {
  const { data: conversation } = useActiveConversation();
  const { conversationId } = useOptionalConversationId();
  const queryClient = useQueryClient();
  const bump = useWorkspaceMutationCounter((state) => state.bump);

  const invalidate = async () => {
    bump();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["workspace-files"] }),
      queryClient.invalidateQueries({ queryKey: ["workspace-file-content"] }),
    ]);
  };

  return {
    conversation,
    conversationId,
    invalidate,
    conversationUrl: conversation?.conversation_url,
    sessionApiKey: conversation?.session_api_key,
    workingDir: conversation?.workspace?.working_dir?.trim() || undefined,
    selectedRepository: conversation?.selected_repository,
  };
}

function reportError(error: unknown): never {
  displayErrorToast(error instanceof Error ? error.message : null);
  throw error;
}

export function useSaveWorkspaceFile() {
  const context = useWorkspaceOperationContext();

  return useMutation({
    mutationFn: async ({
      path,
      content,
    }: {
      path: string;
      content: string;
    }) => {
      try {
        await AgentServerRuntimeService.writeFile(
          context.conversationUrl,
          context.sessionApiKey,
          toAbsoluteWorkspacePath(context, path),
          content,
          context.conversationId ?? undefined,
        );
        await context.invalidate();
      } catch (error) {
        reportError(error);
      }
    },
    meta: { disableToast: true },
  });
}

export function useWorkspaceFileMutations() {
  const context = useWorkspaceOperationContext();

  const createFile = useMutation({
    mutationFn: async ({ path }: { path: string }) => {
      try {
        await AgentServerRuntimeService.writeFile(
          context.conversationUrl,
          context.sessionApiKey,
          toAbsoluteWorkspacePath(context, path),
          "",
          context.conversationId ?? undefined,
        );
        await context.invalidate();
      } catch (error) {
        reportError(error);
      }
    },
    meta: { disableToast: true },
  });

  const createFolder = useMutation({
    mutationFn: async ({ path }: { path: string }) => {
      try {
        await AgentServerRuntimeService.createDirectory(
          context.conversationUrl,
          context.sessionApiKey,
          toAbsoluteWorkspacePath(context, path),
          context.workingDir,
          context.conversationId ?? undefined,
        );
        await context.invalidate();
      } catch (error) {
        reportError(error);
      }
    },
    meta: { disableToast: true },
  });

  const deletePath = useMutation({
    mutationFn: async ({ path }: { path: string }) => {
      try {
        await AgentServerRuntimeService.deletePath(
          context.conversationUrl,
          context.sessionApiKey,
          toAbsoluteWorkspacePath(context, path),
          context.workingDir,
          context.conversationId ?? undefined,
        );
        await context.invalidate();
      } catch (error) {
        reportError(error);
      }
    },
    meta: { disableToast: true },
  });

  const renamePath = useMutation({
    mutationFn: async ({ from, to }: { from: string; to: string }) => {
      try {
        await AgentServerRuntimeService.renamePath(
          context.conversationUrl,
          context.sessionApiKey,
          toAbsoluteWorkspacePath(context, from),
          toAbsoluteWorkspacePath(context, to),
          context.workingDir,
          context.conversationId ?? undefined,
        );
        await context.invalidate();
      } catch (error) {
        reportError(error);
      }
    },
    meta: { disableToast: true },
  });

  const copyPath = useMutation({
    mutationFn: async ({ from, to }: { from: string; to: string }) => {
      try {
        await AgentServerRuntimeService.copyPath(
          context.conversationUrl,
          context.sessionApiKey,
          toAbsoluteWorkspacePath(context, from),
          toAbsoluteWorkspacePath(context, to),
          context.workingDir,
          context.conversationId ?? undefined,
        );
        await context.invalidate();
      } catch (error) {
        reportError(error);
      }
    },
    meta: { disableToast: true },
  });

  return { createFile, createFolder, deletePath, renamePath, copyPath };
}
