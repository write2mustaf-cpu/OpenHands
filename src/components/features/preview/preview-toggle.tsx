import { MonitorPlay } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ChatActionTooltip } from "#/components/features/chat/chat-action-tooltip";
import { usePreviewStore } from "#/stores/preview-store";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { mobileTopBarIconButtonClassName } from "#/utils/mobile-top-bar-icon-button-classes";
import {
  ICON_BUTTON_COMPACT_SIZE_CLASS,
  ICON_GLYPH_COMPACT_SIZE_CLASS,
} from "#/utils/icon-button-classes";

export function PreviewToggle({
  conversationId,
  enabled,
  disabled = false,
}: {
  conversationId: string;
  enabled: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation("openhands");
  const isOpen = usePreviewStore((state) =>
    Boolean(state.openByConversation[conversationId]),
  );
  const toggle = usePreviewStore((state) => state.toggle);

  if (!enabled || disabled) return null;

  const label = isOpen ? t(I18nKey.PREVIEW$HIDE) : t(I18nKey.PREVIEW$SHOW);

  return (
    <ChatActionTooltip tooltip={label} ariaLabel={label}>
      <button
        type="button"
        data-testid="preview-toggle"
        aria-label={label}
        aria-pressed={isOpen}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          toggle(conversationId);
        }}
        className={cn(
          mobileTopBarIconButtonClassName,
          ICON_BUTTON_COMPACT_SIZE_CLASS,
          "self-center",
          isOpen && "bg-contrast/10 text-foreground",
        )}
      >
        <MonitorPlay
          className={cn(ICON_GLYPH_COMPACT_SIZE_CLASS, "shrink-0")}
          aria-hidden
        />
      </button>
    </ChatActionTooltip>
  );
}
