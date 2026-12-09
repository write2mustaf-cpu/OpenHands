import { useTranslation } from "react-i18next";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import {
  ModalBody,
  MODAL_MAX_WIDTH_VIEWPORT,
} from "#/components/shared/modals/modal-body";
import { ModalCloseButton } from "#/components/shared/modals/modal-close-button";
import { BaseModalTitle } from "#/components/shared/modals/confirmation-modals/base-modal";
import { I18nKey } from "#/i18n/declaration";
import { Branch, GitRepository } from "#/types/git";
import { Provider } from "#/types/settings";
import { useUserProviders } from "#/hooks/use-user-providers";
import { RepositorySelectionForm } from "./repo-selection-form";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

interface OpenRepositoryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (selection: {
    repository: GitRepository;
    branch: Branch;
    provider: Provider | null;
    toolRepositories: ToolRepositorySpec[];
  }) => void;
}

export function OpenRepositoryDialog({
  isOpen,
  onClose,
  onConfirm,
}: OpenRepositoryDialogProps) {
  const { t } = useTranslation("openhands");
  const { isLoadingSettings } = useUserProviders();

  if (!isOpen) return null;

  return (
    <ModalBackdrop onClose={onClose}>
      <ModalBody
        width="sm"
        className={`relative items-start border border-border !gap-4 ${MODAL_MAX_WIDTH_VIEWPORT} file-discovery-viewport-height overflow-y-auto custom-scrollbar`}
      >
        <ModalCloseButton
          onClose={onClose}
          testId="close-open-repository-dialog"
        />
        <div className="w-full pe-6">
          <BaseModalTitle title={t(I18nKey.COMMON$OPEN_REPOSITORY)} />
        </div>

        <div className="w-full" data-testid="open-repository-dialog-body">
          <RepositorySelectionForm
            isLoadingSettings={isLoadingSettings}
            onConfirm={(selection) => {
              onConfirm(selection);
              onClose();
            }}
          />
        </div>
      </ModalBody>
    </ModalBackdrop>
  );
}
