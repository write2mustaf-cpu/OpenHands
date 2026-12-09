import { cn } from "#/utils/utils";
import CloseIcon from "#/icons/close.svg?react";

interface RemoveButtonProps {
  onClick: () => void;
  className?: React.HTMLAttributes<HTMLDivElement>["className"];
  "aria-label"?: string;
}

export function RemoveButton({
  onClick,
  className,
  "aria-label": ariaLabel,
}: RemoveButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      data-button-3d="flat"
      className={cn(
        "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-muted",
        className,
      )}
    >
      <CloseIcon className="size-3.5 text-white" />
    </button>
  );
}
