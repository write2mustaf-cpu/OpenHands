import {
  sessionActivityKey,
  useSessionActivityStore,
} from "#/stores/session-activity-store";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PluginSpec } from "#/api/conversation-service/agent-server-conversation-service.types";
import { SuggestedTask } from "#/utils/types";
import { Provider } from "#/types/settings";
import { useTracking } from "#/hooks/use-tracking";
import { useLlmProfiles } from "#/hooks/query/use-llm-profiles";
import { useAgentProfiles } from "#/hooks/query/use-agent-profiles";
import { useSettings } from "#/hooks/query/use-settings";
import { useMetaProfiles } from "#/hooks/query/use-meta-profiles";
import { useActiveBackend } from "#/contexts/active-backend-context";
import PluginsManagementService, {
  type InstalledPluginInfo,
} from "#/api/plugins-management-service";
import { PLUGINS_QUERY_KEYS } from "#/hooks/query/query-keys";
import { launchConversation } from "#/hooks/mutation/resolve-conversation-launch";
import { pluginReferenceKey } from "#/utils/plugin-display";
import { useQuotaCopy } from "#/components/features/settings/quotas/quota-copy";
import {
  QuotaExceededError,
  QuotaUnavailableError,
  commitQuota,
  newQuotaOperationId,
  releaseQuota,
  reserveQuota,
} from "#/services/quota-service";
import {
  mergeStoredConversationMetadata,
  toPluginCoordinates,
  type WorkspaceMode,
} from "#/api/conversation-metadata-store";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

export interface CreateConversationVariables {
  query?: string;
  automationSetup?: boolean;
  automationSetupTags?: Record<string, string>;
  automationSetupContext?: string;
  repository?: {
    name: string;
    gitProvider: Provider;
    /** The connected git provider to clone with; omit to use the type's default. */
    gitProviderId?: number;
    branch?: string;
  };
  suggestedTask?: SuggestedTask;
  conversationInstructions?: string;
  /** System-prompt context appended after the built-in launch suffixes. */
  conversationSystemSuffix?: string;
  /** Read-only reference repositories selected with the project repository. */
  toolRepositories?: ToolRepositorySpec[];
  parentConversationId?: string;
  agentType?: "default" | "plan";
  plugins?: PluginSpec[];
  workingDir?: string;
  workspaceMode?: WorkspaceMode;
  // Cloud only: start inside this existing sandbox instead of provisioning
  // one (the sidebar's "New Conversation in Sandbox"). Local backends have no
  // sandboxes, and the local launch path ignores it.
  sandboxId?: string;
  // Launch from a specific AgentProfile (local backend). When omitted, the
  // active AgentProfile (if any) is used so home-composed conversations
  // launch from the user's selected profile (#3727).
  agentProfileId?: string;
  // Cloud: run on this LLM profile (a member's home pick) without activating it.
  llmProfile?: string;
  // Home launcher only: a home-page LLM profile pick was made before the first
  // message, so suppress "Run on first message" routing for this single launch.
  // Non-home callers omit it so they route as usual.
  suppressRouterAtStart?: boolean;
  entryPoint?: string; // analytics only; not forwarded to the service
}

export const CREATE_CONVERSATION_MUTATION_KEY = ["create-conversation"];

interface CreateConversationResponse {
  conversation_id: string;
  session_api_key: string | null;
  url: string | null;
  task_id?: string;
}

interface UseCreateConversationOptions {
  /**
   * Set by callers that report a failed create themselves, so the global
   * mutation error toast doesn't repeat it.
   */
  disableToast?: boolean;
}

export const useCreateConversation = ({
  disableToast = false,
}: UseCreateConversationOptions = {}) => {
  const queryClient = useQueryClient();
  const { trackConversationCreated } = useTracking();
  // Warm the profile caches — the launch awaits the same queries via
  // ensureQueryData, so a warm cache makes home-launch instant. The hooks'
  // maybe-unresolved data is deliberately NOT read at launch time: activation
  // is pointer-only (it never writes agent_settings), so racing a cold cache
  // into the agent_settings fallback would silently launch the wrong agent.
  const { backend, orgId } = useActiveBackend();
  useLlmProfiles();
  useAgentProfiles();
  // Read the "Run on first message" toggle from the warmed settings
  // query so the cloud path can stamp the router instruction without a
  // settings round-trip at conversation creation. The local path reads the
  // toggle from its own settings fetch inside the encrypted-settings builder.
  const { data: settings } = useSettings();
  // The active meta-profile gates the suffix on the cloud path: with no
  // active router the agent-server does not attach `route_task_to_model`, so
  // emitting the instruction would tell the agent to call a tool it lacks.
  const { data: metaProfiles } = useMetaProfiles();
  const quotaCopy = useQuotaCopy();

  return useMutation({
    mutationKey: CREATE_CONVERSATION_MUTATION_KEY,
    meta: { disableToast },
    mutationFn: async (
      variables: CreateConversationVariables,
    ): Promise<CreateConversationResponse> => {
      const {
        query,
        automationSetup,
        automationSetupTags,
        automationSetupContext,
        conversationInstructions,
        conversationSystemSuffix,
        toolRepositories,
        plugins,
        repository,
        workingDir,
        workspaceMode,
        parentConversationId,
        agentType,
        agentProfileId,
        llmProfile,
        sandboxId,
        suppressRouterAtStart,
      } = variables;

      // Child conversations are launched by an agent, not by the user, so
      // they must not spend the user's creation budget.
      const quotaOperationId = parentConversationId
        ? null
        : newQuotaOperationId();
      if (quotaOperationId) {
        const reservation = await reserveQuota("create", quotaOperationId);
        if (!reservation.ok) {
          throw reservation.reason === "unavailable"
            ? new QuotaUnavailableError("create", quotaCopy.quotaUnavailable)
            : new QuotaExceededError("create", quotaCopy.createLimitReached);
        }
      }

      // The active AgentProfile is the default launch profile for new
      // conversations (#3727), on both local and cloud.
      let conversation: Awaited<ReturnType<typeof launchConversation>>;
      try {
        conversation = await launchConversation(
          {
            queryClient,
            backendId: backend.id,
            orgId,
            isCloud: backend.kind === "cloud",
            agentProfileId,
          },
          {
            initialUserMsg: query,
            automationSetup,
            ...(automationSetupTags ? { automationSetupTags } : {}),
            automationSetupContext,
            conversationInstructions,
            conversationSystemSuffix,
            toolRepositories,
            plugins,
            metadata: repository
              ? {
                  selected_repository: repository.name,
                  selected_branch: repository.branch ?? null,
                  git_provider: repository.gitProvider,
                  ...(repository.gitProviderId != null
                    ? { git_provider_id: repository.gitProviderId }
                    : {}),
                }
              : null,
            workingDirOverride: workingDir,
            workspaceMode,
            parentConversationId,
            agentType,
            ...(llmProfile ? { llmProfile } : {}),
            ...(sandboxId ? { sandboxId } : {}),
            // Cloud only; a local launch reads the toggle itself and gates it
            // on the launched profile's router. Only stamped when on, so the
            // e2e snapshot tests that assert the exact createConversation
            // payload stay stable. The active meta-profile gates the suffix:
            // no router attached means no route-at-start instruction.
            ...(settings?.run_router_at_conversation_start &&
            !suppressRouterAtStart
              ? {
                  runRouterAtConversationStart: true,
                  hasActiveMetaProfile: !!metaProfiles?.active_meta_profile,
                }
              : {}),
            // Local: the builder gates the route-at-start suffix on this rather
            // than reading the store, so child/`/new` launches (which don't pass
            // it) are unaffected by a pending home pick. Only threaded when a
            // pick was made so the payload-snapshot tests stay byte-identical
            // otherwise.
            ...(suppressRouterAtStart ? { suppressRouterAtStart } : {}),
          },
        );
      } catch (error) {
        if (quotaOperationId) {
          await releaseQuota("create", quotaOperationId).catch(() => undefined);
        }
        throw error;
      }

      if (quotaOperationId) {
        await commitQuota("create", quotaOperationId).catch(() => undefined);
      }

      // Cloud conversations have no app_conversation_id until the sandbox is
      // READY.
      const localConversationId = conversation.app_conversation_id;
      // Snapshot the conversation's plugins into client-side metadata so the
      // in-conversation plugins view can show what's loaded (coordinates only
      // — strip parameters, which may carry secrets). The agent-server doesn't
      // return a live conversation's loaded plugins, so this snapshot is the
      // source for that view. Two sources, deduped by coordinates:
      //   1. plugins explicitly attached at creation (e.g. the /launch flow);
      //   2. enabled installed plugins, which the SDK auto-loads into every new
      //      local conversation (see use-set-plugin-enabled).
      const explicitPlugins = plugins?.map(toPluginCoordinates) ?? [];
      let attachedPlugins: PluginSpec[] = explicitPlugins;
      if (localConversationId) {
        let installed: InstalledPluginInfo[] = [];
        try {
          installed = await queryClient.ensureQueryData({
            // Same key `usePlugins` writes. Unscoped, this served the previous
            // backend's list and attached plugins the target server lacks.
            queryKey: [...PLUGINS_QUERY_KEYS.installed, backend.id, orgId],
            queryFn: () => PluginsManagementService.listInstalledPlugins(),
          });
        } catch {
          // Best-effort: never let plugin lookup block conversation creation.
        }
        const seen = new Set(explicitPlugins.map(pluginReferenceKey));
        const enabledInstalled = installed
          .filter((plugin) => plugin.enabled)
          .map((plugin) => ({
            source: plugin.source,
            ref: plugin.resolved_ref ?? null,
            repo_path: plugin.repo_path ?? null,
            // Keep the human-friendly name so the plugins view shows e.g.
            // "city-weather" rather than deriving "local" from the source.
            name: plugin.name,
          }))
          .filter((plugin) => !seen.has(pluginReferenceKey(plugin)));
        attachedPlugins = [...explicitPlugins, ...enabledInstalled];
      }
      // Merge so the metadata the launch just persisted is preserved.
      if (localConversationId && attachedPlugins.length) {
        mergeStoredConversationMetadata(localConversationId, {
          plugins: attachedPlugins,
        });
      }
      if (localConversationId && toolRepositories?.length) {
        mergeStoredConversationMetadata(localConversationId, {
          tool_repositories: toolRepositories,
        });
      }

      // OpenHands cloud pattern: when the start task isn't immediately
      // READY (cloud sandbox is still provisioning),
      // app_conversation_id is null. We return a `task-{id}` URL so the
      // conversation route's useTaskPolling can drive it to READY and
      // then redirect to the real `/conversations/{app_conversation_id}`.
      const conversationId = conversation.app_conversation_id
        ? conversation.app_conversation_id
        : `task-${conversation.id}`;

      const activity = useSessionActivityStore.getState();
      const activityKey = sessionActivityKey(backend.id, orgId, conversationId);
      activity.begin(activityKey, "initialize");
      if (conversation.app_conversation_id)
        activity.observe(activityKey, "READY");

      return {
        conversation_id: conversationId,
        session_api_key: null,
        url: conversation.agent_server_url,
        task_id: conversation.id,
      };
    },
    onSuccess: async (data, variables) => {
      trackConversationCreated({
        conversationId: data.conversation_id,
        taskId: data.task_id,
        hasRepository: !!variables.repository,
        gitProvider: variables.repository?.gitProvider,
        hasWorkspace: !!variables.workingDir,
        workspaceMode: variables.workspaceMode,
        hasInitialQuery: !!variables.query,
        agentType: variables.agentType,
        hasParentConversation: !!variables.parentConversationId,
        entryPoint: variables.entryPoint,
      });

      // Invalidate (rather than remove) so the existing paginated list stays
      // rendered while a background refetch picks up the new conversation.
      // `removeQueries` would wipe the cache and force the panel back to its
      // initial loading state, dropping loaded pages and scroll position.
      queryClient.invalidateQueries({
        queryKey: ["user", "conversations"],
      });
      // The cloud path returns a start task (no app_conversation_id
      // yet); the sidebar surfaces those via `useStartTasks` which doesn't
      // poll, so invalidate it explicitly so the in-flight task shows up
      // in the conversation list immediately.
      queryClient.invalidateQueries({
        queryKey: ["start-tasks"],
      });
    },
  });
};
