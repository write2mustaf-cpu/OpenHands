import React from "react";
import { MoreVertical, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppearancePortal } from "#/components/shared/appearance-portal";
import { I18nKey } from "#/i18n/declaration";
import { useClickOutsideElement } from "#/hooks/use-click-outside-element";
import { useCloseOnEscape } from "#/hooks/use-close-on-escape";
import { matchesSearchText } from "#/utils/search-normalization";
import { chatInputIconButtonClassName } from "#/utils/form-control-classes";
import { cn } from "#/utils/utils";
import type { ConversationCommandId } from "#/constants/conversation-commands";

export type ConversationCommandGroupId =
  "repository" | "files" | "build" | "tools" | "ai" | "settings";

export interface ConversationCommandItem {
  id: ConversationCommandId;
  group: ConversationCommandGroupId;
  label: string;
  icon: React.ReactNode;
  /** Extra words the search should match, not shown to the user. */
  keywords?: string[];
  disabled?: boolean;
  /** Whether the agent may run this command through the client tool. Defaults
   * to true; user-gesture actions (file pickers, dictation) opt out. */
  agentInvocable?: boolean;
  onSelect: () => void;
}

const GROUP_ORDER: ConversationCommandGroupId[] = [
  "repository",
  "files",
  "build",
  "tools",
  "ai",
  "settings",
];

const GROUP_LABEL_KEYS: Record<ConversationCommandGroupId, I18nKey> = {
  repository: I18nKey.CHAT_COMMANDS$GROUP_REPOSITORY,
  files: I18nKey.CHAT_COMMANDS$GROUP_FILES,
  build: I18nKey.CHAT_COMMANDS$GROUP_BUILD,
  tools: I18nKey.CHAT_COMMANDS$GROUP_TOOLS,
  ai: I18nKey.CHAT_COMMANDS$GROUP_AI,
  settings: I18nKey.COMMAND_MENU$GROUP_SETTINGS,
};

const MENU_WIDTH = 340;
const VIEWPORT_GAP = 8;

interface ConversationCommandMenuProps {
  items: ConversationCommandItem[];
  disabled?: boolean;
  /** Extra controls rendered under the command list, such as model or Git
   * actions. Receives the menu's close callback so nested pickers can close
   * the whole menu after a selection. */
  footer?: React.ReactNode | ((close: () => void) => React.ReactNode);
  triggerClassName?: string;
}

export function ConversationCommandMenu({
  items,
  disabled = false,
  footer,
  triggerClassName,
}: ConversationCommandMenuProps) {
  const { t } = useTranslation("openhands");
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [portalStyle, setPortalStyle] = React.useState<React.CSSProperties>();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const optionRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const menuRef = useClickOutsideElement<HTMLDivElement>(
    () => setIsOpen(false),
    triggerRef,
  );
  useCloseOnEscape(isOpen, () => setIsOpen(false), triggerRef);

  const filteredItems = React.useMemo(
    () =>
      items.filter((item) =>
        matchesSearchText([item.label, ...(item.keywords ?? [])], query),
      ),
    [items, query],
  );

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  React.useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return undefined;

    const trigger = triggerRef.current;
    const updatePosition = () => {
      const rect = trigger.getBoundingClientRect();
      const left = Math.max(
        VIEWPORT_GAP,
        Math.min(rect.left, window.innerWidth - MENU_WIDTH - VIEWPORT_GAP),
      );
      setPortalStyle({
        position: "fixed",
        left,
        bottom: window.innerHeight - rect.top + VIEWPORT_GAP,
        width: MENU_WIDTH,
        zIndex: 9999,
      });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen]);

  const runItem = (item: ConversationCommandItem | undefined) => {
    if (!item || item.disabled) return;
    setIsOpen(false);
    item.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        filteredItems.length === 0 ? 0 : (index + 1) % filteredItems.length,
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) =>
        filteredItems.length === 0
          ? 0
          : (index - 1 + filteredItems.length) % filteredItems.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      runItem(filteredItems[activeIndex]);
    }
  };

  const activeItem = filteredItems[activeIndex];
  const showFooter = Boolean(footer) && query.length === 0;

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        className={cn(
          chatInputIconButtonClassName,
          "size-8",
          isOpen && "bg-contrast/10 text-contrast",
          triggerClassName,
        )}
        aria-label={t(I18nKey.CHAT_INTERFACE$MORE_INPUT_ACTIONS)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        data-testid="conversation-command-menu-trigger"
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setIsOpen((open) => !open);
        }}
      >
        <MoreVertical className="size-4" aria-hidden />
      </button>

      {isOpen && typeof document !== "undefined" && portalStyle ? (
        <AppearancePortal>
          <div
            ref={menuRef}
            style={portalStyle}
            role="dialog"
            aria-label={t(I18nKey.CHAT_COMMANDS$ARIA_LABEL)}
            data-testid="conversation-command-menu"
            className={cn(
              "flex flex-col overflow-hidden rounded-xl border border-border bg-surface",
              "shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-150",
            )}
          >
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <Search className="size-4 shrink-0 text-text-dim" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t(I18nKey.COMMAND_MENU$PLACEHOLDER)}
                aria-label={t(I18nKey.COMMAND_MENU$SEARCH_LABEL)}
                role="combobox"
                aria-expanded="true"
                aria-controls="conversation-command-listbox"
                aria-activedescendant={
                  activeItem
                    ? `conversation-command-option-${activeItem.id}`
                    : undefined
                }
                className="h-8 min-w-0 flex-1 bg-transparent text-sm text-contrast outline-none placeholder:text-text-dim"
              />
              {query ? (
                <button
                  type="button"
                  className="inline-flex size-6 items-center justify-center rounded-md text-muted hover:bg-surface-raised hover:text-contrast"
                  aria-label={t(I18nKey.COMMAND_MENU$CLEAR_SEARCH_LABEL)}
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

            <div
              id="conversation-command-listbox"
              role="listbox"
              aria-label={t(I18nKey.CHAT_COMMANDS$ARIA_LABEL)}
              className="custom-scrollbar max-h-120 min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5"
            >
              {filteredItems.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted">
                  {t(I18nKey.CHAT_COMMANDS$EMPTY)}
                </p>
              ) : (
                GROUP_ORDER.map((groupId) => {
                  const groupItems = filteredItems.filter(
                    (item) => item.group === groupId,
                  );
                  if (groupItems.length === 0) return null;
                  return (
                    <section key={groupId} className="py-1">
                      <div className="px-2 pb-1 pt-1 text-4xs font-semibold uppercase tracking-label text-text-dim">
                        {t(GROUP_LABEL_KEYS[groupId])}
                      </div>
                      {groupItems.map((item) => {
                        const index = filteredItems.indexOf(item);
                        const isActive = index === activeIndex;
                        return (
                          <button
                            key={item.id}
                            ref={(node) => {
                              if (node) optionRefs.current.set(item.id, node);
                              else optionRefs.current.delete(item.id);
                            }}
                            id={`conversation-command-option-${item.id}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            data-testid={`conversation-command-${item.id}`}
                            disabled={item.disabled}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => runItem(item)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-contrast",
                              "transition-colors duration-100",
                              isActive && "bg-interactive-hover",
                              item.disabled
                                ? "cursor-not-allowed opacity-50"
                                : "cursor-pointer hover:bg-interactive-hover",
                            )}
                          >
                            <span className="flex size-5 shrink-0 items-center justify-center text-muted">
                              {item.icon}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                              {item.label}
                            </span>
                          </button>
                        );
                      })}
                    </section>
                  );
                })
              )}
            </div>

            {showFooter ? (
              <div className="max-h-80 overflow-y-auto border-t border-border px-2 py-2 custom-scrollbar">
                {typeof footer === "function"
                  ? footer(() => setIsOpen(false))
                  : footer}
              </div>
            ) : null}

            <div className="border-t border-border px-3 py-1.5 text-4xs text-text-dim">
              {t(I18nKey.COMMAND_MENU$FOOTER_HINT)}
            </div>
          </div>
        </AppearancePortal>
      ) : null}
    </div>
  );
}
