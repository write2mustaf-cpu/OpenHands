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
import {
  getConversationCommandDefinition,
  type ConversationCommandGroupId,
  type ConversationCommandId,
} from "#/constants/conversation-commands";
import {
  executeConversationCommand,
  type ConversationCommandArgs,
} from "#/services/conversation-commands";
import {
  selectRecentCommandIds,
  useConversationCommandLogStore,
} from "#/stores/conversation-command-log-store";

export interface ConversationCommandItem {
  id: ConversationCommandId;
  label: string;
  icon: React.ReactNode;
  /** Overrides the registry group; defaults to the definition's group. */
  group?: ConversationCommandGroupId;
  /** Extra search words on top of the definition's keywords. */
  keywords?: string[];
  disabled?: boolean;
  /** Short explanation shown on a disabled card, e.g. "Choose a repository first". */
  disabledReason?: string;
  /** Overrides the registry value; user-gesture actions opt out. */
  agentInvocable?: boolean;
  onSelect: (
    args?: ConversationCommandArgs,
  ) => void | Promise<void> | (() => void | Promise<void>);
  /** Static undo for commands whose inverse does not depend on run state. */
  undo?: (args?: ConversationCommandArgs) => void | Promise<void>;
}

const GROUP_ORDER: ConversationCommandGroupId[] = [
  "repository",
  "files",
  "apps",
  "build",
  "ai",
  "tools",
  "settings",
];

const GROUP_LABEL_KEYS: Record<ConversationCommandGroupId, I18nKey> = {
  repository: I18nKey.CHAT_COMMANDS$GROUP_REPOSITORY,
  files: I18nKey.CHAT_COMMANDS$GROUP_FILES,
  apps: I18nKey.CHAT_COMMANDS$GROUP_APPS,
  build: I18nKey.CHAT_COMMANDS$GROUP_BUILD,
  tools: I18nKey.CHAT_COMMANDS$GROUP_TOOLS,
  ai: I18nKey.CHAT_COMMANDS$GROUP_AI,
  settings: I18nKey.COMMAND_MENU$GROUP_SETTINGS,
};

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
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const optionRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const menuRef = useClickOutsideElement<HTMLDivElement>(
    () => setIsOpen(false),
    triggerRef,
  );
  useCloseOnEscape(isOpen, () => setIsOpen(false), triggerRef);

  const logEntries = useConversationCommandLogStore((state) => state.entries);

  const resolvedItems = React.useMemo(
    () =>
      items.map((item) => {
        const definition = getConversationCommandDefinition(item.id);
        return {
          item,
          group: item.group ?? definition?.group ?? "tools",
          keywords: [
            ...(item.keywords ?? []),
            ...(definition?.keywords ?? []),
            ...(definition?.description ? [definition.description] : []),
          ],
        };
      }),
    [items],
  );

  const filteredEntries = React.useMemo(
    () =>
      resolvedItems.filter(({ item, keywords }) =>
        matchesSearchText([item.label, ...keywords], query),
      ),
    [resolvedItems, query],
  );

  const recentIds = React.useMemo(
    () => (query ? [] : selectRecentCommandIds(logEntries)),
    [logEntries, query],
  );

  // Recents float to the top so the most-used commands are one click away,
  // while keeping the keyboard order identical to the visual order.
  const visibleEntries = React.useMemo(() => {
    if (recentIds.length === 0) return filteredEntries;
    const byId = new Map(
      filteredEntries.map((entry) => [entry.item.id, entry]),
    );
    const recent = recentIds
      .map((id) => byId.get(id as ConversationCommandId))
      .filter((entry): entry is (typeof filteredEntries)[number] =>
        Boolean(entry),
      );
    const recentSet = new Set(recent.map((entry) => entry.item.id));
    return [
      ...recent,
      ...filteredEntries.filter((entry) => !recentSet.has(entry.item.id)),
    ];
  }, [filteredEntries, recentIds]);

  const sections = React.useMemo(() => {
    if (visibleEntries.length === 0) return [];
    if (query) {
      return [{ id: "all", label: null, entries: visibleEntries }];
    }
    const recentSet = new Set(recentIds);
    const next: {
      id: string;
      label: string | null;
      entries: typeof visibleEntries;
    }[] = [];
    const recentEntries = visibleEntries.filter((entry) =>
      recentSet.has(entry.item.id),
    );
    if (recentEntries.length > 0) {
      next.push({
        id: "recent",
        label: t(I18nKey.CHAT_COMMANDS$GROUP_RECENT),
        entries: recentEntries,
      });
    }
    for (const groupId of GROUP_ORDER) {
      const entries = visibleEntries.filter(
        (entry) => entry.group === groupId && !recentSet.has(entry.item.id),
      );
      if (entries.length > 0) {
        next.push({
          id: groupId,
          label: t(GROUP_LABEL_KEYS[groupId]),
          entries,
        });
      }
    }
    return next;
  }, [query, recentIds, t, visibleEntries]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const runItem = (entry: (typeof visibleEntries)[number] | undefined) => {
    if (!entry || entry.item.disabled) return;
    const { item } = entry;
    const definition = getConversationCommandDefinition(item.id);
    if (
      definition?.permission === "destructive" &&
      !window.confirm(
        t(I18nKey.CHAT_COMMANDS$CONFIRM_DESTRUCTIVE, { command: item.label }),
      )
    ) {
      return;
    }
    setIsOpen(false);
    const result = executeConversationCommand(item.id);
    // The composer registers its commands in an effect, so a click before
    // that (or in an isolated render) still runs the item's own handler.
    if (!result.ok && result.reason === "unavailable") item.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        visibleEntries.length === 0 ? 0 : (index + 1) % visibleEntries.length,
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) =>
        visibleEntries.length === 0
          ? 0
          : (index - 1 + visibleEntries.length) % visibleEntries.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      runItem(visibleEntries[activeIndex]);
    }
  };

  const activeItem = visibleEntries[activeIndex]?.item;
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

      {isOpen && typeof document !== "undefined" ? (
        <AppearancePortal>
          <div className="fixed inset-0 z-[9999] flex items-end justify-center">
            <button
              type="button"
              aria-label={t(I18nKey.SUPPORT$CANCEL)}
              data-testid="conversation-command-backdrop"
              onClick={() => setIsOpen(false)}
              className="absolute inset-0 bg-black/50 animate-in fade-in-0 duration-150"
            />
            <div
              ref={menuRef}
              role="dialog"
              aria-modal="true"
              aria-label={t(I18nKey.CHAT_COMMANDS$ARIA_LABEL)}
              data-testid="conversation-command-menu"
              className={cn(
                "relative flex max-h-[80dvh] w-full max-w-3xl sm:max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-border bg-surface safe-area-bottom",
                "shadow-2xl animate-in slide-in-from-bottom-4 duration-200",
              )}
            >
              <div className="flex flex-col items-center gap-1 pt-2">
                <span aria-hidden className="h-1 w-10 rounded-full bg-border" />
              </div>

              <div className="flex items-center justify-between gap-2 px-4 pt-2">
                <h2 className="text-base font-semibold text-contrast">
                  {t(I18nKey.CHAT_INTERFACE$MORE_INPUT_ACTIONS)}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label={t(I18nKey.SUPPORT$CANCEL)}
                  className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-raised hover:text-contrast"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>

              <div className="px-4 pb-2">
                <div className="flex items-center gap-2 rounded-xl border border-border-input bg-base-secondary px-3">
                  <Search
                    className="size-4 shrink-0 text-text-dim"
                    aria-hidden
                  />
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
                    className="h-11 min-w-0 flex-1 bg-transparent text-base text-contrast outline-none placeholder:text-text-dim"
                  />
                  {query ? (
                    <button
                      type="button"
                      className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-surface-raised hover:text-contrast"
                      aria-label={t(I18nKey.COMMAND_MENU$CLEAR_SEARCH_LABEL)}
                      onClick={() => {
                        setQuery("");
                        inputRef.current?.focus();
                      }}
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
              </div>

              <div
                id="conversation-command-listbox"
                role="listbox"
                aria-label={t(I18nKey.CHAT_COMMANDS$ARIA_LABEL)}
                className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4"
              >
                {visibleEntries.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">
                    {t(I18nKey.CHAT_COMMANDS$EMPTY)}
                  </p>
                ) : (
                  sections.map((section) => (
                    <section
                      key={section.id}
                      className="pb-2"
                      data-testid={`conversation-command-group-${section.id}`}
                    >
                      {section.label ? (
                        <h3 className="px-1 pb-2 pt-3 text-xs font-semibold uppercase tracking-label text-text-dim">
                          {section.label}
                        </h3>
                      ) : null}
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {section.entries.map((entry) => {
                          const { item } = entry;
                          const definition = getConversationCommandDefinition(
                            item.id,
                          );
                          const index = visibleEntries.indexOf(entry);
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
                              title={definition?.description}
                              data-testid={`conversation-command-${item.id}`}
                              disabled={item.disabled}
                              onMouseEnter={() => setActiveIndex(index)}
                              onClick={() => runItem(entry)}
                              className={cn(
                                "flex min-h-20 w-full flex-col items-start gap-1 rounded-xl border border-border bg-base-secondary p-3 text-left",
                                "transition-colors duration-100",
                                isActive &&
                                  "border-accent/60 bg-interactive-hover",
                                item.disabled
                                  ? "cursor-not-allowed opacity-50"
                                  : "cursor-pointer hover:bg-interactive-hover",
                              )}
                            >
                              <span className="flex size-8 items-center justify-center rounded-lg bg-surface text-contrast [&>svg]:size-5">
                                {item.icon}
                              </span>
                              <span className="text-sm font-medium leading-tight text-contrast">
                                {item.label}
                              </span>
                              <span className="line-clamp-2 text-3xs text-muted">
                                {item.disabled && item.disabledReason
                                  ? item.disabledReason
                                  : definition?.description}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))
                )}

                {showFooter ? (
                  <div className="mt-2 border-t border-border pt-2">
                    {typeof footer === "function"
                      ? footer(() => setIsOpen(false))
                      : footer}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </AppearancePortal>
      ) : null}
    </div>
  );
}
