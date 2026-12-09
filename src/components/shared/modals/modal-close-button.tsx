import { useTranslation } from "react-i18next";
import ModalCloseIcon from "#/icons/modal-close.svg?react";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { iconButtonClassName } from "#/utils/icon-button-classes";

interface ModalCloseButtonProps {
  onClose: () => void;
  testId?: string;
  className?: string;
  disabled?: boolean;
}

export function ModalCloseButton({
  onClose,
  testId,
  className,
  disabled = false,
}: ModalCloseButtonProps) {
  const { t } = useTranslation("openhands");

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClose}
      disabled={disabled}
      aria-label={t(I18nKey.BUTTON$CLOSE)}
      data-button-3d="flat"
      className={cn(
        "absolute end-4 top-4 z-10 text-tertiary-alt hover:bg-surface-raised hover:text-contrast disabled:cursor-not-allowed disabled:opacity-50",
        iconButtonClassName,
        "size-10",
        className,
      )}
    >
      <ModalCloseIcon aria-hidden className="size-5" />
    </button>
  );
}
