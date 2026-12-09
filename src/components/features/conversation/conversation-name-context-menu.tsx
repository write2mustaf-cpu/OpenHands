import React from "react";
import { ExternalLink, Gauge, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useClickOutsideElement } from "#/hooks/use-click-outside-element";
import { useBreakpoint } from "#/hooks/use-breakpoint";
import { clampLeftToViewport } from "#/hooks/use-popover-fixed-placement";
import { cn } from "#/utils/utils";
import { ContextMenu } from "#/ui/context-menu";
import { ContextMenuListItem } from "../context-menu/context-menu-list-item";
import { Divider } from "#/ui/divider";
import { hapticFeedback } from "#/utils/haptics";
import { ToggleSwitchVisual } from "#/ui/toggle-switch";
import { I18nKey } from "#/i18n/declaration";

import EditIcon from "#/icons/u-edit.svg?react";
import SkillsIcon from "#/icons/skills.svg?react";
import FishingHookIcon from "#/icons/fishing-hook.svg?react";
import ToolsIcon from "#/icons/u-tools.svg?react";
import DownloadIcon from "#/icons/u-download.svg?react";
import CloseIcon from "#/icons/u-close.svg?react";
import DeleteIcon from "#/icons/u-delete.svg?react";
import CopyIcon from "#/icons/copy.svg?react";
import { ConversationNameContextMenuIconText } from "./conversation-name-context-menu-icon-text";
import { ArchivedDisabledTooltip } from "../context-menu/archived-disabled-tooltip";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
import { AppearancePortal } from "#/components/shared/appearance-portal";

interface ConversationNameContextMenuProps {
  onClose: () => void;
  onRename?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onDelete?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onStop?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onDisplayCost?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onShowAgentTools?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onShowSkills?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onShowHooks?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onTogglePublic?: (nextIsPublic: boolean) => void;
  onCopyShareLink?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onExportTranscript?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onDownloadConversation?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  shareUrl?: string;
  /** Optional Git/repository group rendered above the conversation actions. */
  gitSection?: React.ReactNode;
  position?: "top" | "bottom";
  /**
   * Element the menu should anchor against. When provided, the menu renders
   * into a portal at the document body using fixed positioning so it cannot be
   * clipped by ancestors with `overflow: hidden` (e.g. the chat panel that
   * sits next to the right-side tabs panel). Pass the trigger itself: Escape
   * returns focus to it.
   */
  anchorRef?: React.RefObject<HTMLElement | null>;
}

function PublicShareToggle({
  isPublic,
  onToggle,
  ariaLabel,
}: {
  isPublic: boolean;
  onToggle: (nextIsPublic: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <label className="relative inline-flex shrink-0 cursor-pointer items-center">
      <input
        className="sr-only"
        type="checkbox"
        data-testid="share-publicly-button"
        checked={isPublic}
        aria-label={ariaLabel}
        onChange={(event) => {
          hapticFeedback("light");
          onToggle(event.target.checked);
        }}
      />
      <ToggleSwitchVisual enabled={isPublic} size="sm" />
    </label>
  );
}

export function ConversationNameContextMenu({
  onClose,
  onRename,
  onDelete,
  onStop,
  onDisplayCost,
  onShowAgentTools,
  onShowSkills,
  onShowHooks,
  onTogglePublic,
  onCopyShareLink,
  onExportTranscript,
  onDownloadConversation,
  shareUrl,
  gitSection,
  position = "bottom",
  anchorRef,
}: ConversationNameContextMenuProps) {
  const isMobile = useBreakpoint();

  const { t } = useTranslation("openhands");
  const { backend, orgId } = useActiveBackend();
  const { data: conversation } = useActiveConversation();
  const isArchivedConversation = useIsArchivedConversation();
  const ref = useClickOutsideElement<HTMLUListElement>(onClose, anchorRef);

  const anchorElement = anchorRef?.current ?? null;
  const [portalStyle, setPortalStyle] = React.useState<React.CSSProperties>();
  // The menu's width is only measurable once it is in the portal, so placement
  // runs again right after the first positioned render, still before paint.
  const isMenuMounted = portalStyle !== undefined;
  React.useLayoutEffect(() => {
    if (!anchorElement) return undefined;

    const updatePosition = () => {
      const rect = anchorElement.getBoundingClientRect();
      if (!rect) return;
      const gap = 8;
      const gutter = 8;
      const menuRect = ref.current?.getBoundingClientRect();
      const menuWidth = menuRect?.width ?? 0;
      const menuHeight = menuRect?.height ?? 0;
      const style: React.CSSProperties = {
        position: "fixed",
        zIndex: 9999,
        overscrollBehavior: "contain",
      };

      if (position === "top") {
        const available = Math.max(160, rect.top - gap - gutter);
        style.bottom = window.innerHeight - rect.top + gap;
        if (!isMobile) {
          style.maxHeight = Math.min(menuHeight || available, available);
        }
      } else {
        const availableBelow = window.innerHeight - rect.bottom - gap - gutter;
        const availableAbove = rect.top - gap - gutter;
        let top = rect.bottom + gap;
        if (menuHeight > availableBelow) {
          top =
            menuHeight <= availableAbove ? rect.top - gap - menuHeight : gutter;
        }
        style.top = top;
        if (!isMobile) {
          style.maxHeight = Math.max(160, window.innerHeight - top - gutter);
        }
      }

      // At phone width the trigger sits near the right edge: keep the whole
      // menu, and every label, inside the viewport.
      style.left = clampLeftToViewport(rect.left, menuWidth);
      setPortalStyle(style);
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    const observer =
      typeof ResizeObserver === "undefined" || !ref.current
        ? null
        : new ResizeObserver(updatePosition);
    if (observer && ref.current) observer.observe(ref.current);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchorElement, position, isMenuMounted, ref, isMobile]);

  React.useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
      anchorElement?.focus();
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [onClose, anchorElement]);
  const hasTools = Boolean(onShowAgentTools || onShowSkills || onShowHooks);
  const hasInfo = Boolean(onDisplayCost);
  const hasControl = Boolean(onStop || onDelete);
  const stopLabelKey =
    backend.kind === "cloud"
      ? I18nKey.COMMON$STOP_SANDBOX
      : I18nKey.COMMON$STOP_CONVERSATION;
  const shouldShowPublicSharing =
    backend.kind === "cloud" && Boolean(onTogglePublic);
  const isPublic = conversation?.public || false;
  // Team org: the backend only serves the share to org members. A personal
  // workspace's org id is its owner's user id, and only the owner sees this menu.
  const isOrgShare =
    Boolean(orgId) &&
    Boolean(conversation?.created_by_user_id) &&
    orgId !== conversation?.created_by_user_id;
  const shareLabel = t(
    isOrgShare
      ? I18nKey.CONVERSATION$SHARE_WITH_ORG_USERS
      : I18nKey.CONVERSATION$SHARE_PUBLICLY,
  );

  const isPortaled = Boolean(anchorElement);
  const portalClassName = isPortaled
    ? "!static !top-auto !bottom-auto !start-auto !end-auto !mt-0"
    : "";

  const menu = (
    <ContextMenu
      ref={ref}
      testId="conversation-name-context-menu"
      position={position}
      alignment="left"
      className={cn(
        // The mobile offset only applies to the inline, absolutely positioned
        // menu; the portaled menu gets its coordinates from `portalStyle`.
        !isPortaled && isMobile ? "end-0 translate-x-[34%] start-auto" : "",
        portalClassName,
        "w-80 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain custom-scrollbar",
        "rounded-xl border-border-subtle/80 bg-surface-raised/90 p-1 shadow-xl backdrop-blur-xl",
        "animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none",
      )}
    >
      {gitSection}
      {gitSection ? <Divider testId="separator-git" inset="menu" /> : null}

      {onRename && (
        <ContextMenuListItem testId="rename-button" onClick={onRename}>
          <ConversationNameContextMenuIconText
            icon={<EditIcon width={16} height={16} />}
            text={t(I18nKey.BUTTON$RENAME)}
          />
        </ContextMenuListItem>
      )}

      {hasTools && <Divider testId="separator-tools" inset="menu" />}

      {onShowSkills && (
        <ArchivedDisabledTooltip isDisabled={isArchivedConversation}>
          <ContextMenuListItem
            testId="show-skills-button"
            onClick={onShowSkills}
            isDisabled={isArchivedConversation}
          >
            <ConversationNameContextMenuIconText
              icon={
                <SkillsIcon
                  width={16}
                  height={16}
                  className="context-menu-icon-stroke"
                  aria-hidden
                />
              }
              text={t(I18nKey.CONVERSATION$SHOW_SKILLS)}
            />
          </ContextMenuListItem>
        </ArchivedDisabledTooltip>
      )}

      {onShowHooks && (
        <ArchivedDisabledTooltip isDisabled={isArchivedConversation}>
          <ContextMenuListItem
            testId="show-hooks-button"
            onClick={onShowHooks}
            isDisabled={isArchivedConversation}
          >
            <ConversationNameContextMenuIconText
              icon={<FishingHookIcon width={16} height={16} aria-hidden />}
              text={t(I18nKey.CONVERSATION$SHOW_HOOKS)}
            />
          </ContextMenuListItem>
        </ArchivedDisabledTooltip>
      )}

      {onShowAgentTools && (
        <ArchivedDisabledTooltip isDisabled={isArchivedConversation}>
          <ContextMenuListItem
            testId="show-agent-tools-button"
            onClick={onShowAgentTools}
            isDisabled={isArchivedConversation}
          >
            <ConversationNameContextMenuIconText
              icon={<ToolsIcon width={16} height={16} />}
              text={t(I18nKey.BUTTON$SHOW_AGENT_TOOLS_AND_METADATA)}
            />
          </ContextMenuListItem>
        </ArchivedDisabledTooltip>
      )}

      {onExportTranscript && (
        <ContextMenuListItem
          testId="export-transcript-button"
          onClick={onExportTranscript}
        >
          <ConversationNameContextMenuIconText
            icon={<DownloadIcon width={16} height={16} />}
            text={t(I18nKey.BUTTON$EXPORT_TRANSCRIPT)}
          />
        </ContextMenuListItem>
      )}

      {onDownloadConversation && (
        <ContextMenuListItem
          testId="download-trajectory-button"
          onClick={onDownloadConversation}
        >
          <ConversationNameContextMenuIconText
            icon={<DownloadIcon width={16} height={16} />}
            text={t(I18nKey.BUTTON$DOWNLOAD_CONVERSATION_DATA)}
          />
        </ContextMenuListItem>
      )}

      {(hasInfo || hasControl) && (
        <Divider testId="separator-info-control" inset="menu" />
      )}

      {onDisplayCost && (
        <ContextMenuListItem
          testId="display-cost-button"
          onClick={onDisplayCost}
        >
          <ConversationNameContextMenuIconText
            icon={<Gauge size={16} />}
            text={t(I18nKey.BUTTON$DISPLAY_COST)}
          />
        </ContextMenuListItem>
      )}

      {shouldShowPublicSharing && onTogglePublic && (
        <li className="flex w-full items-center gap-2 rounded px-2 py-2 hover:bg-interactive-hover">
          <span className="flex shrink-0 items-center text-muted" aria-hidden>
            <Share2 size={16} />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{shareLabel}</span>
          <div className="flex shrink-0 items-center">
            {isPublic && shareUrl && onCopyShareLink && (
              <div className="me-2 flex items-center gap-0.5">
                <button
                  type="button"
                  data-testid="copy-share-link-button"
                  onClick={onCopyShareLink}
                  className="rounded p-0.5 text-muted hover:bg-interactive-selected hover:text-foreground cursor-pointer [&_svg]:text-current"
                  title={t(I18nKey.BUTTON$COPY_TO_CLIPBOARD)}
                >
                  <CopyIcon width={14} height={14} />
                </button>
                <a
                  data-testid="open-share-link-button"
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  className="rounded p-0.5 text-muted no-underline visited:text-muted hover:bg-interactive-selected hover:text-foreground cursor-pointer [&_svg]:text-current"
                  title={t(I18nKey.BUTTON$OPEN_IN_NEW_TAB)}
                >
                  <ExternalLink size={14} aria-hidden />
                </a>
              </div>
            )}
            <PublicShareToggle
              isPublic={isPublic}
              onToggle={onTogglePublic}
              ariaLabel={shareLabel}
            />
          </div>
        </li>
      )}

      {onStop && (
        <ArchivedDisabledTooltip isDisabled={isArchivedConversation}>
          <ContextMenuListItem
            testId="stop-button"
            onClick={onStop}
            isDisabled={isArchivedConversation}
          >
            <ConversationNameContextMenuIconText
              icon={<CloseIcon width={16} height={16} />}
              text={t(stopLabelKey)}
            />
          </ContextMenuListItem>
        </ArchivedDisabledTooltip>
      )}

      {onDelete && (
        <ContextMenuListItem testId="delete-button" onClick={onDelete}>
          <ConversationNameContextMenuIconText
            icon={<DeleteIcon width={16} height={16} />}
            text={t(I18nKey.COMMON$DELETE_CONVERSATION)}
          />
        </ContextMenuListItem>
      )}
    </ContextMenu>
  );

  if (isPortaled) {
    if (typeof document === "undefined" || !portalStyle) {
      return null;
    }
    return (
      <AppearancePortal>
        <div style={portalStyle}>{menu}</div>
      </AppearancePortal>
    );
  }

  return menu;
}
