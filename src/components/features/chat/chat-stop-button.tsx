import { useTranslation } from "react-i18next";
import PauseIcon from "#/icons/pause.svg?react";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { iconButtonSmallClassName } from "#/utils/icon-button-classes";

export interface ChatStopButtonProps {
  handleStop: () => void;
}

export function ChatStopButton({ handleStop }: ChatStopButtonProps) {
  const { t } = useTranslation("openhands");

  return (
    <button
      type="button"
      onClick={handleStop}
      data-testid="stop-button"
      aria-label={t(I18nKey.BUTTON$STOP)}
      data-button-3d="flat"
      className={cn(iconButtonSmallClassName, "cursor-pointer")}
    >
      <PauseIcon className="block size-4 shrink-0 text-current" />
    </button>
  );
}
