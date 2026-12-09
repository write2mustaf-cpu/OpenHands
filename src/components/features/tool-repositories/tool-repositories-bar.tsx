import React from "react";
import { useTranslation } from "react-i18next";
import { GitBranch, Loader2, Plus, X } from "lucide-react";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useLaunchRepository } from "#/hooks/use-launch-repository";
import { useConversationToolRepositories } from "#/hooks/use-conversation-tool-repositories";
import { useToolRepositorySetup } from "#/hooks/use-tool-repository-setup";
import { OpenRepositoryModal } from "#/components/features/chat/open-repository-modal";
import { ManageToolRepositoriesModal } from "./manage-tool-repositories-modal";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

function setupTone(repository: ToolRepositorySpec) {
  if (repository.setupStatus === "ready") return "bg-feedback-success";
  if (repository.setupStatus === "error") return "bg-feedback-error";
  if (
    repository.setupStatus === "cloning" ||
    repository.setupStatus === "indexing" ||
    repository.setupStatus === "pending"
  ) {
    return "bg-feedback-warning";
  }
  return "bg-muted";
}

/**
 * Conversation-level chips for the writable project repository and every
 * read-only tool repository. The project chip opens the existing repository
 * picker; tool chips open the manage modal.
 */
export function ToolRepositoriesBar() {
  const { t } = useTranslation("openhands");
  const { data: conversation } = useActiveConversation();
  const launchRepository = useLaunchRepository();
  const { repositories, updateLocal, save } = useConversationToolRepositories();
  const { removeRepository, isSetupRunning } = useToolRepositorySetup({
    repositories,
    updateLocal,
  });
  const [projectModalOpen, setProjectModalOpen] = React.useState(false);
  const [manageModalOpen, setManageModalOpen] = React.useState(false);

  const projectRepository = conversation?.selected_repository ?? null;
  const projectProvider = conversation?.git_provider ?? null;

  if (!conversation || (!projectRepository && repositories.length === 0)) {
    return null;
  }

  const remove = (repository: ToolRepositorySpec) => {
    removeRepository(repository);
    void save(repositories.filter((entry) => entry.id !== repository.id));
  };

  return (
    <>
      <div
        className="flex w-full flex-wrap items-center gap-1.5 px-1 pb-2"
        data-testid="tool-repositories-bar"
      >
        {projectRepository ? (
          <button
            type="button"
            onClick={() => setProjectModalOpen(true)}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-2xs font-medium text-contrast transition-colors hover:bg-surface-raised"
            data-testid="project-repository-chip"
          >
            <GitBranch className="size-3 shrink-0" aria-hidden />
            <span className="truncate">
              {t(I18nKey.TOOL_REPOSITORIES$PROJECT_CHIP, {
                repository: projectRepository,
              })}
            </span>
          </button>
        ) : null}

        {repositories.map((repository) => (
          <span
            key={repository.id}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-surface px-2 py-1 text-2xs text-contrast"
            data-testid="tool-repository-chip"
          >
            <span
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                setupTone(repository),
              )}
              aria-hidden
            />
            <button
              type="button"
              onClick={() => setManageModalOpen(true)}
              className="min-w-0 truncate text-start"
              title={repository.fullName}
            >
              {t(I18nKey.TOOL_REPOSITORIES$TOOLS_CHIP, {
                repository: repository.fullName,
              })}
            </button>
            {repository.setupStatus === "cloning" ||
            repository.setupStatus === "indexing" ? (
              <Loader2 className="size-3 animate-spin text-muted" aria-hidden />
            ) : null}
            <button
              type="button"
              onClick={() => remove(repository)}
              aria-label={t(I18nKey.TOOL_REPOSITORIES$REMOVE)}
              title={t(I18nKey.TOOL_REPOSITORIES$REMOVE)}
              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-raised hover:text-feedback-error"
              data-testid="remove-tool-repository-chip"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}

        <button
          type="button"
          onClick={() => setManageModalOpen(true)}
          aria-label={t(I18nKey.TOOL_REPOSITORIES$MANAGE)}
          title={t(I18nKey.TOOL_REPOSITORIES$MANAGE)}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-muted transition-colors hover:bg-surface hover:text-contrast"
          data-testid="manage-tool-repositories-button"
        >
          <Plus className="size-3.5" aria-hidden />
        </button>
        {isSetupRunning ? (
          <span className="sr-only" role="status">
            {t(I18nKey.TOOL_REPOSITORIES$INDEXING)}
          </span>
        ) : null}
      </div>

      <OpenRepositoryModal
        isOpen={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        onLaunch={launchRepository}
        defaultProvider={projectProvider ?? undefined}
        defaultGitProviderId={conversation.git_provider_id}
      />

      <ManageToolRepositoriesModal
        isOpen={manageModalOpen}
        onClose={() => setManageModalOpen(false)}
        repositories={repositories}
        projectRepository={projectRepository}
        onSave={(next) => {
          void save(next);
        }}
        onRetry={(repository) => {
          updateLocal(repository.id, {
            setupStatus: "pending",
            setupError: undefined,
          });
          setManageModalOpen(false);
        }}
      />
    </>
  );
}
