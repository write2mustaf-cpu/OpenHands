import React from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  GitCommitHorizontal,
  LoaderCircle,
  RefreshCw,
  Search,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useTaskPolling } from "#/hooks/query/use-task-polling";
import { useLocalGitInfo } from "#/hooks/query/use-local-git-info";
import { useRepositoryBranchesPaginated } from "#/hooks/query/use-repository-branches";
import { useSearchBranches } from "#/hooks/query/use-search-branches";
import { useDebounce } from "#/hooks/use-debounce";
import { useSettings } from "#/hooks/query/use-settings";
import { useUserProviders } from "#/hooks/use-user-providers";
import { useUnifiedWebSocketStatus } from "#/hooks/use-unified-websocket-status";
import { useConversationWebSocket } from "#/contexts/conversation-websocket-context";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
import { useGitPromptSender } from "#/hooks/use-git-prompt-sender";
import { getStoredConversationMetadata } from "#/api/conversation-metadata-store";
import { GitProviderIcon } from "#/components/shared/git-provider-icon";
import { ContextMenuListItem } from "#/components/features/context-menu/context-menu-list-item";
import { dropdownMenuRowForegroundClassName } from "#/utils/dropdown-classes";
import {
  cn,
  constructRepositoryUrl,
  getCreateNewBranchPrompt,
  getCreatePRPrompt,
  getGitCommitPrompt,
  getGitPullPrompt,
  getGitPushPrompt,
  getGitSwitchBranchPrompt,
  getGitSyncPrompt,
} from "#/utils/utils";
import { I18nKey } from "#/i18n/declaration";
import { Provider } from "#/types/settings";

import ArrowDownIcon from "#/icons/u-arrow-down.svg?react";
import ArrowUpIcon from "#/icons/u-arrow-up.svg?react";
import CodeBranchIcon from "#/icons/u-code-branch.svg?react";
import PrIcon from "#/icons/u-pr.svg?react";
import RepoForkedIcon from "#/icons/repo-forked.svg?react";

interface ConversationGitMenuSectionProps {
  onClose: () => void;
  onConnectRepository: () => void;
}

interface GitMenuRowProps {
  testId: string;
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick?: () => void;
  disabled?: boolean;
  href?: string;
  trailing?: React.ReactNode;
}

function GitMenuRow({
  testId,
  icon,
  label,
  description,
  onClick,
  disabled = false,
  href,
  trailing,
}: GitMenuRowProps) {
  const content = (
    <>
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted [&_svg]:text-current">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium leading-5 text-foreground">
          {label}
        </span>
        <span className="mt-0.5 block text-xs leading-4 text-muted">
          {description}
        </span>
      </span>
      {trailing}
    </>
  );

  const className = cn(
    dropdownMenuRowForegroundClassName,
    "!items-start !whitespace-normal gap-3 px-2.5 py-2.5",
  );

  if (href && !disabled) {
    return (
      <li>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-testid={testId}
          className={className}
          onClick={onClick}
        >
          {content}
          <ExternalLink
            className="mt-1 size-3.5 shrink-0 text-muted"
            aria-hidden
          />
        </a>
      </li>
    );
  }

  return (
    <li>
      <ContextMenuListItem
        testId={testId}
        onClick={() => onClick?.()}
        isDisabled={disabled}
        className="!items-start !whitespace-normal gap-3 px-2.5 py-2.5"
      >
        {content}
      </ContextMenuListItem>
    </li>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <li aria-hidden className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted">
      {children}
    </li>
  );
}

export function ConversationGitMenuSection({
  onClose,
  onConnectRepository,
}: ConversationGitMenuSectionProps) {
  const { t } = useTranslation("openhands");
  const { data: conversation } = useActiveConversation();
  const { repositoryInfo } = useTaskPolling();
  const { data: localGitInfo } = useLocalGitInfo();
  const { data: settings } = useSettings();
  const { providers } = useUserProviders();
  const { backend } = useActiveBackend();
  const isArchivedConversation = useIsArchivedConversation();
  const webSocketStatus = useUnifiedWebSocketStatus();
  const conversationWebSocket = useConversationWebSocket();
  const isLoadingHistory = conversationWebSocket?.isLoadingHistory ?? false;
  const sendGitPrompt = useGitPromptSender();
  const [branchesOpen, setBranchesOpen] = React.useState(false);
  const [branchQuery, setBranchQuery] = React.useState("");
  const debouncedBranchQuery = useDebounce(branchQuery, 250);
  const trimmedBranchQuery = debouncedBranchQuery.trim();

  const isLocalBackend = backend.kind === "local";
  const providerTokensReady = isLocalBackend || providers.length > 0;
  const selectedRepository =
    conversation?.selected_repository ||
    repositoryInfo?.selectedRepository ||
    localGitInfo?.repository ||
    null;
  const gitProvider = (conversation?.git_provider ||
    repositoryInfo?.gitProvider ||
    localGitInfo?.provider) as Provider | undefined;
  const selectedBranch =
    conversation?.selected_branch ||
    repositoryInfo?.selectedBranch ||
    localGitInfo?.branch ||
    null;
  const hasRepository = Boolean(selectedRepository && gitProvider);
  const isConversationReady =
    Boolean(conversation) && webSocketStatus === "OPEN" && !isLoadingHistory;

  const storedMetadata = conversation?.id
    ? getStoredConversationMetadata(conversation.id)
    : null;
  const workspacePath = storedMetadata?.selected_workspace ?? null;
  const workspaceName = workspacePath
    ? workspacePath.replace(/\/+$/, "").split("/").pop() || null
    : null;

  const {
    data: branchData,
    isLoading: isLoadingBranches,
    isError: isBranchesError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useRepositoryBranchesPaginated(
    selectedRepository,
    30,
    gitProvider,
    conversation?.git_provider_id ?? null,
  );

  const { data: searchBranchResults, isFetching: isSearchingBranches } =
    useSearchBranches(
      selectedRepository,
      trimmedBranchQuery,
      30,
      gitProvider,
      conversation?.git_provider_id ?? null,
    );

  React.useEffect(() => {
    if (!branchesOpen) setBranchQuery("");
  }, [branchesOpen]);

  const branches = React.useMemo(() => {
    const seen = new Set<string>();
    return (branchData?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((branch) => {
        if (seen.has(branch.name)) return false;
        seen.add(branch.name);
        return true;
      });
  }, [branchData]);

  const isBranchSearchActive = trimmedBranchQuery.length > 0;
  const visibleBranches = isBranchSearchActive
    ? (searchBranchResults ?? [])
    : branches;
  const isBranchListLoading = isBranchSearchActive
    ? isSearchingBranches
    : isLoadingBranches;
  const hasBranchListError = !isBranchSearchActive && isBranchesError;

  const providerHost = gitProvider
    ? settings?.provider_tokens_set[gitProvider]
    : null;
  const repositoryUrl =
    selectedRepository && gitProvider
      ? constructRepositoryUrl(gitProvider, selectedRepository, providerHost)
      : undefined;

  const repositoryLabel =
    selectedRepository || workspaceName || t(I18nKey.COMMON$NO_REPOSITORY);
  const branchLabel = selectedBranch || t(I18nKey.COMMON$NO_BRANCH);

  const statusLabel = !hasRepository
    ? t(I18nKey.CONVERSATION$GIT_STATUS_NO_REPOSITORY)
    : !providerTokensReady
      ? t(I18nKey.CONVERSATION$GIT_STATUS_PROVIDER_REQUIRED)
      : !isConversationReady
        ? t(I18nKey.CONVERSATION$GIT_STATUS_CONNECTING)
        : t(I18nKey.CONVERSATION$READY);
  const statusTone = !hasRepository
    ? "text-muted"
    : !providerTokensReady
      ? "text-feedback-warning"
      : !isConversationReady
        ? "text-feedback-warning"
        : "text-feedback-success";

  const canRunGit =
    hasRepository &&
    providerTokensReady &&
    isConversationReady &&
    !isArchivedConversation;

  const runGitPrompt = (prompt: string) => {
    if (!canRunGit) return;
    sendGitPrompt(prompt);
    onClose();
  };

  const openRepository = () => {
    if (isArchivedConversation) return;
    if (repositoryUrl) {
      window.open(repositoryUrl, "_blank", "noopener,noreferrer");
      onClose();
      return;
    }
    onConnectRepository();
    onClose();
  };

  const switchBranch = (branchName: string) => {
    if (!canRunGit || branchName === selectedBranch) return;
    sendGitPrompt(getGitSwitchBranchPrompt(branchName));
    onClose();
  };

  return (
    <>
      <li
        data-testid="conversation-git-menu"
        className="mx-1 mb-1 rounded-xl border border-border-subtle/70 bg-surface/70 p-3"
      >
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-raised text-foreground">
            {gitProvider ? (
              <GitProviderIcon gitProvider={gitProvider} className="size-4" />
            ) : (
              <RepoForkedIcon width={16} height={16} />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className="block truncate text-sm font-semibold text-foreground"
              title={repositoryLabel}
            >
              {repositoryLabel}
            </span>
            <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted">
              <CodeBranchIcon width={11} height={11} aria-hidden />
              <span className="truncate" title={branchLabel}>
                {branchLabel}
              </span>
            </span>
          </span>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
              statusTone,
            )}
          >
            <span className="size-1.5 rounded-full bg-current" aria-hidden />
            {statusLabel}
          </span>
        </div>
      </li>

      <GroupLabel>{t(I18nKey.CONVERSATION$GIT_ACTIONS)}</GroupLabel>

      <GitMenuRow
        testId="git-menu-commit"
        icon={<GitCommitHorizontal className="size-4" aria-hidden />}
        label={t(I18nKey.CONVERSATION$GIT_COMMIT)}
        description={t(I18nKey.CONVERSATION$GIT_COMMIT_DESCRIPTION)}
        onClick={() => runGitPrompt(getGitCommitPrompt())}
        disabled={!canRunGit}
      />

      <GitMenuRow
        testId="git-menu-pull"
        icon={<ArrowDownIcon width={16} height={16} aria-hidden />}
        label={t(I18nKey.COMMON$PULL)}
        description={t(I18nKey.CONVERSATION$GIT_PULL_DESCRIPTION)}
        onClick={() => runGitPrompt(getGitPullPrompt())}
        disabled={!canRunGit}
      />

      <GitMenuRow
        testId="git-menu-push"
        icon={<ArrowUpIcon width={16} height={16} aria-hidden />}
        label={t(I18nKey.COMMON$PUSH)}
        description={t(I18nKey.CONVERSATION$GIT_PUSH_DESCRIPTION)}
        onClick={() => runGitPrompt(getGitPushPrompt(gitProvider ?? "github"))}
        disabled={!canRunGit}
      />

      <GitMenuRow
        testId="git-menu-sync"
        icon={<RefreshCw className="size-4" aria-hidden />}
        label={t(I18nKey.CONVERSATION$GIT_SYNC)}
        description={t(I18nKey.CONVERSATION$GIT_SYNC_DESCRIPTION)}
        onClick={() => runGitPrompt(getGitSyncPrompt(gitProvider ?? "github"))}
        disabled={!canRunGit}
      />

      <GitMenuRow
        testId="git-menu-create-pr"
        icon={<PrIcon width={16} height={16} aria-hidden />}
        label={t(I18nKey.COMMON$CREATE_PR)}
        description={t(I18nKey.CONVERSATION$GIT_PR_DESCRIPTION)}
        onClick={() => runGitPrompt(getCreatePRPrompt(gitProvider ?? "github"))}
        disabled={!canRunGit}
      />

      <GroupLabel>{t(I18nKey.CONVERSATION$BRANCH)}</GroupLabel>

      <GitMenuRow
        testId="git-menu-branch"
        icon={<CodeBranchIcon width={16} height={16} aria-hidden />}
        label={branchLabel}
        description={t(I18nKey.CONVERSATION$GIT_BRANCH_DESCRIPTION)}
        onClick={() => setBranchesOpen((open) => !open)}
        disabled={!canRunGit}
        trailing={
          <ChevronDown
            className={cn(
              "mt-0.5 size-4 shrink-0 text-muted transition-transform duration-200",
              branchesOpen && "rotate-180",
            )}
            aria-hidden
          />
        }
      />

      {branchesOpen && canRunGit ? (
        <li className="mx-1 mb-1 rounded-lg border border-border-subtle bg-surface/60 p-1">
          <div className="sticky top-0 z-10 bg-surface/95 p-1 backdrop-blur-sm">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute start-2 top-1/2 size-3 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <input
                type="search"
                value={branchQuery}
                onChange={(event) => setBranchQuery(event.target.value)}
                placeholder={t(I18nKey.CONVERSATION$GIT_SEARCH_BRANCHES)}
                aria-label={t(I18nKey.CONVERSATION$GIT_SEARCH_BRANCHES)}
                dir="auto"
                className="w-full rounded-md border border-border-subtle bg-surface py-1.5 pe-2 ps-7 text-base text-foreground outline-none placeholder:text-muted focus:border-accent/50 sm:text-xs"
              />
            </label>
          </div>
          <div className="max-h-48 overflow-y-auto custom-scrollbar">
            {isBranchListLoading ? (
              <div className="flex items-center gap-2 px-2 py-2 text-xs text-muted">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                {t(I18nKey.CONVERSATION$GIT_LOADING_BRANCHES)}
              </div>
            ) : hasBranchListError ? (
              <div className="px-2 py-2 text-xs text-feedback-error">
                {t(I18nKey.COMMON$FAILED_TO_LOAD)}
              </div>
            ) : visibleBranches.length === 0 ? (
              <div className="px-2 py-2 text-xs text-muted">
                {t(I18nKey.CONVERSATION$GIT_NO_BRANCHES)}
              </div>
            ) : (
              visibleBranches.map((branch) => {
                const isCurrent = branch.name === selectedBranch;
                return (
                  <button
                    key={branch.name}
                    type="button"
                    data-testid={`git-menu-branch-${branch.name}`}
                    onClick={() => switchBranch(branch.name)}
                    disabled={isCurrent}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm",
                      isCurrent
                        ? "cursor-default text-foreground"
                        : "cursor-pointer text-muted hover:bg-interactive-hover hover:text-foreground",
                    )}
                  >
                    <CodeBranchIcon
                      width={13}
                      height={13}
                      className="shrink-0"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate" dir="auto">
                      {branch.name}
                    </span>
                    {isCurrent ? (
                      <Check className="size-3.5 shrink-0" aria-hidden />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
          {!isBranchSearchActive && hasNextPage ? (
            <button
              type="button"
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted hover:bg-interactive-hover hover:text-foreground disabled:opacity-50"
            >
              {isFetchingNextPage ? (
                <LoaderCircle className="size-3 animate-spin" aria-hidden />
              ) : null}
              {t(I18nKey.CONVERSATION$GIT_LOAD_MORE_BRANCHES)}
            </button>
          ) : null}
        </li>
      ) : null}

      <GitMenuRow
        testId="git-menu-new-branch"
        icon={<CodeBranchIcon width={16} height={16} aria-hidden />}
        label={t(I18nKey.COMMON$CREATE_NEW_BRANCH)}
        description={t(I18nKey.CONVERSATION$GIT_NEW_BRANCH_DESCRIPTION)}
        onClick={() => runGitPrompt(getCreateNewBranchPrompt())}
        disabled={!canRunGit}
      />

      <GroupLabel>{t(I18nKey.CONVERSATION$REPOSITORY)}</GroupLabel>

      <GitMenuRow
        testId="git-menu-repository"
        icon={
          gitProvider ? (
            <GitProviderIcon gitProvider={gitProvider} className="size-4" />
          ) : (
            <RepoForkedIcon width={16} height={16} aria-hidden />
          )
        }
        label={
          selectedRepository
            ? t(I18nKey.COMMON$OPEN_REPOSITORY)
            : isLocalBackend
              ? t(I18nKey.CONVERSATION$GIT_LOCAL_WORKSPACE)
              : t(I18nKey.COMMON$CONNECT_REPO)
        }
        description={t(I18nKey.CONVERSATION$GIT_REPOSITORY_DESCRIPTION)}
        onClick={openRepository}
        href={repositoryUrl}
        disabled={isArchivedConversation || (isLocalBackend && !hasRepository)}
      />

      {isArchivedConversation || !hasRepository || !providerTokensReady ? (
        <li className="px-2.5 pb-2 pt-1 text-xs leading-4 text-muted">
          {isArchivedConversation
            ? t(I18nKey.CONVERSATION$GIT_ARCHIVED)
            : t(I18nKey.CONVERSATION$GIT_ACTIONS_DISABLED)}
        </li>
      ) : null}
    </>
  );
}
