import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  buildToolRepositoryRemoveScript,
  buildToolRepositorySetupScript,
  parseToolRepositorySetupOutput,
} from "#/api/tool-repositories-service";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBashCommandRunner } from "#/hooks/use-bash-command-runner";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

interface UseToolRepositorySetupOptions {
  repositories: ToolRepositorySpec[];
  updateLocal: (id: string, patch: Partial<ToolRepositorySpec>) => void;
}

const inFlight = new Set<string>();

/**
 * Clones and indexes pending tool repositories through the conversation's
 * bash endpoint. Runs one at a time so a large checkout cannot starve the
 * project workspace or the UI.
 */
export function useToolRepositorySetup({
  repositories,
  updateLocal,
}: UseToolRepositorySetupOptions) {
  const queryClient = useQueryClient();
  const { data: conversation } = useActiveConversation();
  const workingDir = conversation?.workspace?.working_dir?.trim();
  const runCommand = useBashCommandRunner(
    conversation?.conversation_url,
    conversation?.session_api_key,
    !!conversation && !!workingDir,
    conversation?.id,
  );
  const updateRef = React.useRef(updateLocal);
  updateRef.current = updateLocal;

  React.useEffect(() => {
    if (!conversation?.id || !workingDir) return;
    if (
      repositories.some(
        (entry) =>
          entry.setupStatus === "cloning" || entry.setupStatus === "indexing",
      )
    ) {
      return;
    }
    const repository = repositories.find(
      (entry) =>
        entry.fullName &&
        entry.validation !== "error" &&
        (entry.setupStatus === "pending" || entry.setupStatus === "idle"),
    );
    if (!repository) return;
    const key = `${conversation.id}:${repository.id}`;
    if (inFlight.has(key)) return;
    inFlight.add(key);

    updateRef.current(repository.id, { setupStatus: "cloning" });
    void (async () => {
      try {
        const result = await runCommand(
          buildToolRepositorySetupScript(repository),
          workingDir,
          300,
        );
        const parsed = parseToolRepositorySetupOutput(result.stdout);
        if (result.exit_code !== 0 || !parsed.cloned) {
          updateRef.current(repository.id, {
            setupStatus: "error",
            setupError: "clone_failed",
          });
          return;
        }
        if (!parsed.index) {
          updateRef.current(repository.id, {
            setupStatus: "error",
            setupError: "index_failed",
          });
          return;
        }
        updateRef.current(repository.id, {
          setupStatus: "ready",
          setupError: undefined,
          large: parsed.index.files.length >= 200,
          index: parsed.index,
        });
        await queryClient.invalidateQueries({
          queryKey: ["user", "conversation", conversation.id],
        });
      } catch (error) {
        updateRef.current(repository.id, {
          setupStatus: "error",
          setupError: error instanceof Error ? error.message : "clone_failed",
        });
      } finally {
        inFlight.delete(key);
      }
    })();
  }, [conversation?.id, queryClient, repositories, runCommand, workingDir]);

  const removeRepository = React.useCallback(
    (repository: ToolRepositorySpec) => {
      if (!workingDir) return;
      void runCommand(
        buildToolRepositoryRemoveScript(repository),
        workingDir,
        60,
      ).catch(() => undefined);
    },
    [runCommand, workingDir],
  );

  return {
    removeRepository,
    isSetupRunning: repositories.some(
      (repository) =>
        repository.setupStatus === "cloning" ||
        repository.setupStatus === "indexing",
    ),
  };
}
