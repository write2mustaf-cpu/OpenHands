import React from "react";
import { useTranslation } from "react-i18next";
import {
  Bug,
  Code2,
  Command,
  FlaskConical,
  FolderOpen,
  FolderTree,
  Gauge,
  Globe,
  Hammer,
  ListChecks,
  Paperclip,
  Puzzle,
  ScanSearch,
  Settings,
  Sparkles,
  SunMoon,
  Terminal,
  Webhook,
  Wrench,
} from "lucide-react";
import { ChatSendButton } from "../chat-send-button";
import { ChatDictationButton } from "../chat-dictation-button";
import { ContextWindowMeter } from "./context-window-meter";
import { ChatInputModelMenuContent } from "./chat-input-model";
import { ChatInputLlmProfileMenuContent } from "./chat-input-llm-profile-picker";
import { ChatInputProfileMenuContent } from "./chat-input-profile-picker";
import { resolvePickerKind } from "./resolve-picker-kind";
import { GitControlBar } from "../git-control-bar";
import {
  ConversationCommandMenu,
  type ConversationCommandItem,
} from "../conversation-command-menu";
import PauseIcon from "#/icons/pause.svg?react";
import { useUnifiedPauseConversation } from "#/hooks/mutation/use-unified-stop-conversation";
import { usePauseConversation } from "#/hooks/mutation/use-pause-conversation";
import { useResumeConversation } from "#/hooks/mutation/use-resume-conversation";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useAgentProfiles } from "#/hooks/query/use-agent-profiles";
import { useAgentProfileAvailability } from "#/hooks/use-agent-profile-availability";
import { useChatInputModelState } from "#/hooks/use-chat-input-model-state";
import { useChatInputLlmProfileState } from "#/hooks/use-chat-input-llm-profile-state";
import { useConversationStore } from "#/stores/conversation-store";
import { useAgentState } from "#/hooks/use-agent-state";
import { AgentState } from "#/types/agent-state";
import { useHandlePlanClick } from "#/hooks/use-handle-plan-click";
import { useNavigation } from "#/context/navigation-context";
import { useSelectConversationTab } from "#/hooks/use-select-conversation-tab";
import { useConversationProjectId } from "#/hooks/query/use-conversation-project";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useConversationNameContextMenu } from "#/hooks/use-conversation-name-context-menu";
import { useSettingsEngine } from "#/hooks/use-settings-engine";
import { useComposerDockedMinimal } from "#/context/composer-docked-context";
import { ProjectFilePicker } from "#/components/features/projects/project-file-picker";
import { SkillsModal } from "#/components/features/conversation-panel/skills-modal";
import { PluginsModal } from "#/components/features/conversation-panel/plugins-modal";
import { HooksModal } from "#/components/features/conversation-panel/hooks-modal";
import { SystemMessageModal } from "#/components/features/conversation-panel/system-message-modal";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import {
  AGENT_BUILD_PROMPT,
  AGENT_FIX_PROMPT,
  AGENT_REVIEW_PROMPT,
  AGENT_TEST_PROMPT,
} from "#/utils/chat-command-prompts";

interface ChatInputActionsProps {
  disabled: boolean;
  canSubmit?: boolean;
  hasStartedConversation?: boolean;
  onAddFileClick?: () => void;
  showButton?: boolean;
  buttonClassName?: string;
  handleSubmit?: () => void;
  onDictationTranscript?: (text: string) => void;
  /** Tracks the text field's editability, not submit availability. */
  isDictationDisabled?: boolean;
  /** Sends a full prompt to the agent without touching the composer. */
  onSendPrompt?: (message: string) => void;
  /** Inserts text at the caret, used by `/model` and `/settings`. */
  onInsertText?: (text: string) => void;
  /** Whether the repository control bar is available for this composer. */
  showGitControlBar?: boolean;
}

export function ChatInputActions({
  disabled,
  canSubmit = true,
  hasStartedConversation,
  onAddFileClick = () => {},
  showButton = true,
  buttonClassName = "",
  handleSubmit = () => {},
  onDictationTranscript,
  isDictationDisabled = false,
  onSendPrompt,
  onInsertText,
  showGitControlBar = true,
}: ChatInputActionsProps) {
  const { t } = useTranslation("openhands");
  const isComposerDockedMinimal = useComposerDockedMinimal();
  const { navigate } = useNavigation();
  const { navigateToTab } = useSelectConversationTab();
  const unifiedPauseMutation = useUnifiedPauseConversation();
  const pauseConversationMutation = usePauseConversation();
  const resumeConversationMutation = useResumeConversation();
  const { conversationId } = useOptionalConversationId();
  const { data: conversation } = useActiveConversation();
  const { backend } = useActiveBackend();
  const isCloud = backend.kind === "cloud";
  const modelState = useChatInputModelState();
  const llmProfileState = useChatInputLlmProfileState();
  const { conversationMode, setConversationMode } = useConversationStore();
  const { handlePlanClick, isCreatingConversation } = useHandlePlanClick();
  const { curAgentState } = useAgentState();
  const engine = useSettingsEngine();
  const projectId = useConversationProjectId();
  const [projectFilePickerOpen, setProjectFilePickerOpen] =
    React.useState(false);

  const pickerKind = resolvePickerKind({ isAcp: modelState.isAcpContext });
  const hasModelMenuRows =
    pickerKind === "model"
      ? modelState.showAcpPicker || Boolean(modelState.displayModel)
      : (llmProfileState.canSwitchProfile &&
          llmProfileState.profiles.length > 0) ||
        (!llmProfileState.canSwitchProfile &&
          Boolean(llmProfileState.currentProfileName));

  const isPreStart = !conversationId || hasStartedConversation === false;
  const agentProfilesForStart = useAgentProfiles({ enabled: isPreStart });
  const agentProfilesAvailable = useAgentProfileAvailability();
  const showAgentProfileSwitch =
    isPreStart &&
    agentProfilesAvailable &&
    !(conversationId?.startsWith("task-") ?? false) &&
    (agentProfilesForStart.data?.profiles?.length ?? 0) > 0;

  const {
    handleShowAgentTools,
    handleShowSkills,
    handleShowPlugins,
    handleShowHooks,
    systemModalVisible,
    setSystemModalVisible,
    skillsModalVisible,
    setSkillsModalVisible,
    pluginsModalVisible,
    setPluginsModalVisible,
    hooksModalVisible,
    setHooksModalVisible,
    systemMessage,
    shouldShowAgentTools,
    shouldShowHooks,
    shouldShowPlugins,
  } = useConversationNameContextMenu({
    conversationId: conversationId ?? undefined,
    executionStatus: conversation?.execution_status,
    showOptions: true,
  });

  const isRunning = curAgentState === AgentState.RUNNING;
  const isPausing =
    unifiedPauseMutation.isPending || pauseConversationMutation.isPending;

  const handleStop = () => {
    if (!conversationId) return;
    pauseConversationMutation.mutate({ conversationId });
  };
  const handleResume = () => {
    if (!conversationId) return;
    resumeConversationMutation.mutate({ conversationId });
  };

  const items = React.useMemo<ConversationCommandItem[]>(() => {
    const next: ConversationCommandItem[] = [];

    next.push({
      id: "attach-files",
      group: "files",
      label: t(I18nKey.CHAT_COMMANDS$ATTACH_FILES),
      icon: <Paperclip className="size-4" aria-hidden />,
      keywords: ["upload", "image", "attachment"],
      disabled,
      onSelect: onAddFileClick,
    });

    if (projectId) {
      next.push({
        id: "project-file",
        group: "files",
        label: t(I18nKey.PROJECTS$ATTACH_FILE),
        icon: <FolderOpen className="size-4" aria-hidden />,
        keywords: ["project"],
        disabled,
        onSelect: () => setProjectFilePickerOpen(true),
      });
    }

    if (conversationId) {
      next.push({
        id: "workspace-files",
        group: "files",
        label: t(I18nKey.CHAT_COMMANDS$WORKSPACE_FILES),
        icon: <FolderTree className="size-4" aria-hidden />,
        keywords: ["explorer", "tree", "open"],
        onSelect: () => navigateToTab("files"),
      });
    }

    const buildActions = [
      {
        id: "build-project",
        label: I18nKey.CHAT_COMMANDS$BUILD_PROJECT,
        icon: <Hammer className="size-4" aria-hidden />,
        prompt: AGENT_BUILD_PROMPT,
        keywords: ["compile", "bundle", "make"],
      },
      {
        id: "fix-errors",
        label: I18nKey.CHAT_COMMANDS$FIX_ERRORS,
        icon: <Bug className="size-4" aria-hidden />,
        prompt: AGENT_FIX_PROMPT,
        keywords: ["errors", "warnings", "debug"],
      },
      {
        id: "run-tests",
        label: I18nKey.CHAT_COMMANDS$RUN_TESTS,
        icon: <FlaskConical className="size-4" aria-hidden />,
        prompt: AGENT_TEST_PROMPT,
        keywords: ["test", "spec", "verify"],
      },
      {
        id: "review-code",
        label: I18nKey.CHAT_COMMANDS$REVIEW_CODE,
        icon: <ScanSearch className="size-4" aria-hidden />,
        prompt: AGENT_REVIEW_PROMPT,
        keywords: ["review", "audit", "security", "quality"],
      },
    ];

    for (const action of buildActions) {
      next.push({
        id: action.id,
        group: "build",
        label: t(action.label),
        icon: action.icon,
        keywords: action.keywords,
        disabled: disabled || !onSendPrompt,
        onSelect: () => onSendPrompt?.(action.prompt),
      });
    }

    if (shouldShowAgentTools) {
      next.push({
        id: "agent-tools",
        group: "tools",
        label: t(I18nKey.SYSTEM_MESSAGE_MODAL$TOOLS_TAB),
        icon: <Wrench className="size-4" aria-hidden />,
        keywords: ["system", "prompt", "metadata"],
        onSelect: handleShowAgentTools,
      });
    }
    if (shouldShowPlugins) {
      next.push({
        id: "plugins",
        group: "tools",
        label: t(I18nKey.PLUGINS_MODAL$TITLE),
        icon: <Puzzle className="size-4" aria-hidden />,
        keywords: ["plugins", "extensions"],
        onSelect: handleShowPlugins,
      });
    }
    next.push({
      id: "skills",
      group: "tools",
      label: t(I18nKey.SKILLS_MODAL$TITLE),
      icon: <Sparkles className="size-4" aria-hidden />,
      keywords: ["skills", "catalog"],
      onSelect: handleShowSkills,
    });
    if (shouldShowHooks) {
      next.push({
        id: "hooks",
        group: "tools",
        label: t(I18nKey.HOOKS_MODAL$TITLE),
        icon: <Webhook className="size-4" aria-hidden />,
        keywords: ["hooks", "automation"],
        onSelect: handleShowHooks,
      });
    }

    if (conversationId) {
      next.push(
        {
          id: "terminal",
          group: "tools",
          label: t(I18nKey.COMMON$TERMINAL),
          icon: <Terminal className="size-4" aria-hidden />,
          keywords: ["shell", "console", "command"],
          onSelect: () => navigateToTab("terminal"),
        },
        {
          id: "browser",
          group: "tools",
          label: t(I18nKey.COMMON$BROWSER),
          icon: <Globe className="size-4" aria-hidden />,
          keywords: ["web", "preview"],
          onSelect: () => navigateToTab("browser"),
        },
        {
          id: "context-usage",
          group: "tools",
          label: t(I18nKey.CHAT_INTERFACE$SHOW_CONTEXT),
          icon: <Gauge className="size-4" aria-hidden />,
          keywords: ["tokens", "usage", "compact"],
          onSelect: () => navigateToTab("usage"),
        },
      );
    }

    if (isCloud && !modelState.isAcpContext) {
      next.push(
        {
          id: "code-mode",
          group: "ai",
          label: t(I18nKey.COMMON$CODE),
          icon: <Code2 className="size-4" aria-hidden />,
          keywords: ["agent", "mode"],
          disabled: conversationMode === "code",
          onSelect: () => setConversationMode("code"),
        },
        {
          id: "plan-mode",
          group: "ai",
          label: t(I18nKey.COMMON$PLAN),
          icon: <ListChecks className="size-4" aria-hidden />,
          keywords: ["agent", "mode", "plan"],
          disabled: conversationMode === "plan" || isCreatingConversation,
          onSelect: () => {
            handlePlanClick();
          },
        },
      );
    }

    next.push(
      {
        id: "settings-commands",
        group: "settings",
        label: t(I18nKey.CHAT_COMMANDS$SETTINGS_COMMANDS),
        icon: <Command className="size-4" aria-hidden />,
        keywords: ["/settings", "command", "engine"],
        disabled: !onInsertText,
        onSelect: () => onInsertText?.("/settings "),
      },
      {
        id: "toggle-theme",
        group: "settings",
        label: t(I18nKey.CHAT_COMMANDS$TOGGLE_THEME),
        icon: <SunMoon className="size-4" aria-hidden />,
        keywords: ["appearance", "light", "dark", "theme"],
        onSelect: () => {
          const nextTheme =
            engine.get("theme") === "light-plus"
              ? "openhands-deepsea"
              : "light-plus";
          void engine.set("theme", nextTheme, { confirm: true });
        },
      },
      {
        id: "open-settings",
        group: "settings",
        label: t(I18nKey.COMMAND_MENU$SETTINGS_TITLE),
        icon: <Settings className="size-4" aria-hidden />,
        keywords: ["preferences", "configuration"],
        onSelect: () => navigate("/settings"),
      },
    );

    return next;
  }, [
    conversationId,
    conversationMode,
    disabled,
    engine,
    handlePlanClick,
    handleShowAgentTools,
    handleShowHooks,
    handleShowPlugins,
    handleShowSkills,
    isCloud,
    isCreatingConversation,
    navigate,
    navigateToTab,
    onAddFileClick,
    onInsertText,
    onSendPrompt,
    projectId,
    setConversationMode,
    shouldShowAgentTools,
    shouldShowHooks,
    shouldShowPlugins,
    t,
  ]);

  const footer = (close: () => void) => (
    <>
      {hasModelMenuRows ? (
        <section className="pb-1" data-testid="conversation-command-model">
          <div className="px-2 pb-1 pt-1 text-4xs font-semibold uppercase tracking-label text-text-dim">
            {t(I18nKey.SETTINGS$AGENT_MODEL)}
          </div>
          <ul className="flex flex-col">
            {pickerKind === "model" ? (
              <ChatInputModelMenuContent model={modelState} onClose={close} />
            ) : (
              <ChatInputLlmProfileMenuContent onClose={close} />
            )}
          </ul>
        </section>
      ) : null}
      {showAgentProfileSwitch ? (
        <section
          className="pb-1"
          data-testid="conversation-command-agent-profile"
        >
          <div className="px-2 pb-1 pt-1 text-4xs font-semibold uppercase tracking-label text-text-dim">
            {t(I18nKey.CHAT$SWITCH_AGENT_PROFILE)}
          </div>
          <ul className="flex flex-col">
            <ChatInputProfileMenuContent onClose={close} />
          </ul>
        </section>
      ) : null}
      {showGitControlBar && conversationId ? (
        <section
          className="border-t border-border-subtle pb-1 pt-1.5"
          data-testid="chat-git-control-bar"
        >
          <div className="px-2 pb-1 pt-1 text-4xs font-semibold uppercase tracking-label text-text-dim">
            {t(I18nKey.CHAT_COMMANDS$GROUP_REPOSITORY)}
          </div>
          <GitControlBar
            onSuggestionsClick={(value) => onSendPrompt?.(value)}
          />
        </section>
      ) : null}
    </>
  );

  const hasFooterContent =
    hasModelMenuRows ||
    showAgentProfileSwitch ||
    (showGitControlBar && Boolean(conversationId));

  const menu = (
    <ConversationCommandMenu
      items={items}
      disabled={disabled}
      footer={hasFooterContent ? footer : undefined}
      triggerClassName={buttonClassName}
    />
  );

  if (!showButton) {
    return null;
  }

  return (
    <div
      className="w-full min-w-0 flex items-center justify-between gap-2"
      data-testid="chat-input-actions"
    >
      <div className="flex min-w-0 items-center gap-1">
        {menu}
        {!isComposerDockedMinimal && onDictationTranscript ? (
          <ChatDictationButton
            onTranscript={onDictationTranscript}
            disabled={isDictationDisabled}
          />
        ) : null}
        {!isComposerDockedMinimal && conversationId ? (
          <ContextWindowMeter />
        ) : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {isRunning ? (
          <button
            type="button"
            onClick={handleStop}
            data-testid="stop-button"
            aria-label={t(I18nKey.BUTTON$STOP)}
            aria-busy={isPausing}
            className={cn(
              "flex size-8 items-center justify-center rounded-full border border-contrast",
              "cursor-pointer hover:bg-contrast/10",
              buttonClassName,
            )}
          >
            <PauseIcon className="block size-4 max-w-none text-current" />
          </button>
        ) : (
          <ChatSendButton
            buttonClassName={buttonClassName}
            handleSubmit={
              curAgentState === AgentState.PAUSED ? handleResume : handleSubmit
            }
            disabled={
              disabled || (curAgentState !== AgentState.PAUSED && !canSubmit)
            }
          />
        )}
      </div>

      <SystemMessageModal
        isOpen={systemModalVisible}
        onClose={() => setSystemModalVisible(false)}
        systemMessage={systemMessage || null}
      />
      {skillsModalVisible ? (
        <SkillsModal onClose={() => setSkillsModalVisible(false)} />
      ) : null}
      {pluginsModalVisible ? (
        <PluginsModal onClose={() => setPluginsModalVisible(false)} />
      ) : null}
      {hooksModalVisible ? (
        <HooksModal onClose={() => setHooksModalVisible(false)} />
      ) : null}
      {projectFilePickerOpen && projectId ? (
        <ProjectFilePicker
          projectId={projectId}
          onClose={() => setProjectFilePickerOpen(false)}
        />
      ) : null}
    </div>
  );
}
