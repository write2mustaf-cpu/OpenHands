import CloseIcon from "#/icons/u-close.svg?react";
import { cn, isMobileDevice } from "#/utils/utils";

interface RemoveFileButtonProps {
  onClick: () => void;
  /** Names the attachment this icon-only button removes. */
  ariaLabel: string;
}

export function RemoveFileButton({
  onClick,
  ariaLabel,
}: RemoveFileButtonProps) {
  const isMobile = isMobileDevice();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      data-button-3d="flat"
      className={cn(
        "absolute end-1 top-1 z-10 flex size-5 cursor-pointer items-center justify-center rounded-full bg-surface opacity-0 transition-opacity duration-200 hover:bg-interactive-hover group-hover:opacity-100 dark:hover:bg-muted",
        isMobile && "opacity-100",
      )}
    >
      <CloseIcon className="size-3 text-contrast" />
    </button>
  );
}
