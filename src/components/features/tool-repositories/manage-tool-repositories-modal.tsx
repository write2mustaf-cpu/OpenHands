import React from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import {
  ModalBody,
  MODAL_MAX_WIDTH_VIEWPORT,
} from "#/components/shared/modals/modal-body";
import { ModalCloseButton } from "#/components/shared/modals/modal-close-button";
import { BaseModalTitle } from "#/components/shared/modals/confirmation-modals/base-modal";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ToolRepositoriesSection } from "./tool-repositories-section";
import { ToolIndexList } from "./tool-index-list";
import { I18nKey } from "#/i18n/declaration";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

interface ManageToolRepositoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  repositories: ToolRepositorySpec[];
  projectRepository?: string | null;
  onSave: (repositories: ToolRepositorySpec[]) => void;
  onRetry: (repository: ToolRepositorySpec) => void;
}

function SetupStatus({
  repository,
  onRetry,
}: {
  repository: ToolRepositorySpec;
  onRetry: (repository: ToolRepositorySpec) => void;
}) {
  const { t } = useTranslation("openhands");
  if (repository.setupStatus === "cloning") {
    return (
      <p className="flex items-center gap-1.5 text-2xs text-muted">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        {t(I18nKey.TOOL_REPOSITORIES$CLONING)}
      </p>
    );
  }
  if (repository.setupStatus === "indexing") {
    return (
      <p className="flex items-center gap-1.5 text-2xs text-muted">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        {t(I18nKey.TOOL_REPOSITORIES$INDEXING)}
      </p>
    );
  }
  if (repository.setupStatus === "error") {
    return (
      <div className="flex items-start justify-between gap-2 rounded-xl bg-feedback-error/10 px-2.5 py-2">
        <p className="flex min-w-0 items-start gap-1.5 text-2xs leading-4 text-feedback-error">
          <AlertCircle className="mt-0.5 size-3 shrink-0" aria-hidden />
          {repository.setupError === "index_failed"
            ? t(I18nKey.TOOL_REPOSITORIES$ERROR_INDEX)
            : t(I18nKey.TOOL_REPOSITORIES$ERROR_CLONE)}
        </p>
        <button
          type="button"
          onClick={() => onRetry(repository)}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2 py-1 text-2xs font-medium text-contrast"
        >
          <RefreshCw className="size-3" aria-hidden />
          {t(I18nKey.TOOL_REPOSITORIES$RETRY)}
        </button>
      </div>
    );
  }
  if (repository.setupStatus === "ready") {
    return (
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-1.5 text-2xs text-feedback-success">
          <CheckCircle2 className="size-3" aria-hidden />
          {t(I18nKey.TOOL_REPOSITORIES$INDEX_READY)}
          {repository.index?.tools.length
            ? ` · ${t(I18nKey.TOOL_REPOSITORIES$TOOL_COUNT, {
                count: repository.index.tools.length,
              })}`
            : ""}
        </p>
        <div>
          <p className="mb-1.5 text-2xs font-medium text-contrast">
            {t(I18nKey.TOOL_REPOSITORIES$DISCOVERED_TITLE)}
          </p>
          <ToolIndexList tools={repository.index?.tools ?? []} />
        </div>
      </div>
    );
  }
  return null;
}

export function ManageToolRepositoriesModal({
  isOpen,
  onClose,
  repositories,
  projectRepository,
  onSave,
  onRetry,
}: ManageToolRepositoriesModalProps) {
  const { t } = useTranslation("openhands");
  const [draft, setDraft] = React.useState(repositories);

  React.useEffect(() => {
    if (isOpen) setDraft(repositories);
  }, [isOpen, repositories]);

  if (!isOpen) return null;

  const saveable = draft.filter(
    (repository) => repository.fullName && repository.validation !== "error",
  );

  return (
    <ModalBackdrop onClose={onClose}>
      <ModalBody
        width="sm"
        className={`relative items-start border border-border !gap-4 ${MODAL_MAX_WIDTH_VIEWPORT} file-discovery-viewport-height overflow-y-auto custom-scrollbar`}
      >
        <ModalCloseButton
          onClose={onClose}
          testId="close-manage-tool-repositories-modal"
        />
        <div className="w-full pe-6">
          <BaseModalTitle title={t(I18nKey.TOOL_REPOSITORIES$MANAGE_TITLE)} />
          <p className="mt-1 text-xs leading-5 text-muted">
            {t(I18nKey.TOOL_REPOSITORIES$MANAGE_DESCRIPTION)}
          </p>
        </div>

        <ToolRepositoriesSection
          repositories={draft}
          onChange={setDraft}
          projectRepository={projectRepository}
        />

        <div className="flex w-full flex-col gap-2">
          {draft.map((repository) => (
            <SetupStatus
              key={`setup-${repository.id}`}
              repository={repository}
              onRetry={onRetry}
            />
          ))}
        </div>

        <div className="flex w-full justify-end gap-2">
          <BrandButton type="button" variant="secondary" onClick={onClose}>
            {t(I18nKey.BUTTON$CANCEL)}
          </BrandButton>
          <BrandButton
            type="button"
            variant="primary"
            isDisabled={draft.length > 0 && saveable.length === 0}
            onClick={() => {
              onSave(saveable);
              onClose();
            }}
            testId="save-tool-repositories-button"
          >
            {t(I18nKey.TOOL_REPOSITORIES$SAVE)}
          </BrandButton>
        </div>
      </ModalBody>
    </ModalBackdrop>
  );
}
