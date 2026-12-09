import {
  ArrowUpDown,
  Check,
  Power,
  PowerOff,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import {
  formControlInlineInputClassName,
  formControlSettingsFieldClassName,
  formControlShellClassName,
} from "#/utils/form-control-classes";
import { cn } from "#/utils/utils";

export type ManagedSkillFilter =
  "all" | "enabled" | "disabled" | "installed" | "suggested" | "auto";

export type ManagedSkillSort = "recent" | "usage" | "name";

interface ManagedSkillsToolbarProps {
  query: string;
  onQueryChange: (value: string) => void;
  filter: ManagedSkillFilter;
  onFilterChange: (value: ManagedSkillFilter) => void;
  sort: ManagedSkillSort;
  onSortChange: (value: ManagedSkillSort) => void;
  selectedCount: number;
  canBulkDelete: boolean;
  canBulkToggle?: boolean;
  canSelectAll?: boolean;
  allSelected: boolean;
  onToggleSelectAll: () => void;
  onBulkEnable: () => void;
  onBulkDisable: () => void;
  onBulkDelete: () => void;
  onClearSelection: () => void;
}

export function ManagedSkillsToolbar({
  query,
  onQueryChange,
  filter,
  onFilterChange,
  sort,
  onSortChange,
  selectedCount,
  canBulkDelete,
  canBulkToggle = true,
  canSelectAll = true,
  allSelected,
  onToggleSelectAll,
  onBulkEnable,
  onBulkDisable,
  onBulkDelete,
  onClearSelection,
}: ManagedSkillsToolbarProps) {
  const { t } = useTranslation("openhands");

  const filters: Array<{ id: ManagedSkillFilter; key: I18nKey }> = [
    { id: "all", key: I18nKey.SETTINGS$PLUGINS_FILTER_ALL },
    { id: "enabled", key: I18nKey.SETTINGS$SKILLS_ENABLED },
    { id: "disabled", key: I18nKey.SETTINGS$SKILLS_DISABLED },
    { id: "installed", key: I18nKey.SETTINGS$PLUGINS_FILTER_INSTALLED },
    { id: "suggested", key: I18nKey.SETTINGS$SKILLS_RECOMMENDED },
    { id: "auto", key: I18nKey.SETTINGS$SKILLS_AUTO_BADGE },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <label className={cn(formControlShellClassName, "flex-1")}>
          <Search
            className="ms-3 size-4 shrink-0 text-tertiary-alt"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t(I18nKey.SETTINGS$SKILLS_SEARCH_PLACEHOLDER)}
            aria-label={t(I18nKey.SETTINGS$SKILLS_SEARCH_PLACEHOLDER)}
            data-testid="managed-skills-search"
            className={formControlInlineInputClassName}
          />
          {query ? (
            <button
              type="button"
              aria-label={t(I18nKey.COMMAND_MENU$CLEAR_SEARCH_LABEL)}
              onClick={() => onQueryChange("")}
              className="me-2 flex size-6 items-center justify-center rounded-md text-tertiary-alt hover:bg-surface-raised hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </label>

        <label className="relative inline-flex min-w-0 items-center">
          <ArrowUpDown
            className="pointer-events-none absolute ms-3 size-4 text-tertiary-alt"
            aria-hidden
          />
          <span className="sr-only">
            {t(I18nKey.SETTINGS$SKILLS_MANAGER_SORT)}
          </span>
          <select
            value={sort}
            onChange={(event) =>
              onSortChange(event.target.value as ManagedSkillSort)
            }
            data-testid="managed-skills-sort"
            className={cn(
              formControlSettingsFieldClassName,
              "appearance-none ps-9 pe-8",
            )}
          >
            <option value="recent">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_SORT_RECENT)}
            </option>
            <option value="usage">{t(I18nKey.COMMON$USAGE)}</option>
            <option value="name">{t(I18nKey.SETTINGS$NAME)}</option>
          </select>
        </label>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {filters.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={filter === entry.id}
            onClick={() => onFilterChange(entry.id)}
            className={cn(
              "inline-flex h-7 items-center rounded-full border px-2.5 text-xs transition-colors",
              filter === entry.id
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border bg-base-secondary text-tertiary-light hover:border-border-input hover:text-foreground",
            )}
          >
            {t(entry.key)}
          </button>
        ))}
        <span className="ms-auto flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={allSelected}
            data-testid="managed-skills-select-all"
            disabled={!canSelectAll}
            onClick={onToggleSelectAll}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-border px-2.5 text-xs text-tertiary-light hover:border-border-input hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
          >
            <Check className="size-3.5" aria-hidden />
            {t(
              allSelected
                ? I18nKey.COMMON$CLEAR_SELECTION
                : I18nKey.SETTINGS$SKILLS_MANAGER_SELECT_ALL,
            )}
          </button>
        </span>
      </div>

      {selectedCount > 0 ? (
        <div
          data-testid="managed-skills-bulk-bar"
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2"
        >
          <span className="text-xs font-medium text-primary">
            {t(I18nKey.PLUGINS$PICKER_SELECTED_COUNT, {
              count: selectedCount,
            })}
          </span>
          <button
            type="button"
            onClick={onBulkEnable}
            disabled={!canBulkToggle}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-base-secondary px-2 text-xs text-foreground hover:bg-surface-raised disabled:pointer-events-none disabled:opacity-40"
          >
            <Power className="size-3.5" aria-hidden />
            {t(I18nKey.COMMON$ENABLE)}
          </button>
          <button
            type="button"
            onClick={onBulkDisable}
            disabled={!canBulkToggle}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-base-secondary px-2 text-xs text-foreground hover:bg-surface-raised disabled:pointer-events-none disabled:opacity-40"
          >
            <PowerOff className="size-3.5" aria-hidden />
            {t(I18nKey.COMMON$DISABLE)}
          </button>
          <button
            type="button"
            onClick={onBulkDelete}
            disabled={!canBulkDelete}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-feedback-error hover:bg-feedback-error/10 disabled:pointer-events-none disabled:opacity-40"
          >
            <Trash2 className="size-3.5" aria-hidden />
            {t(I18nKey.BUTTON$DELETE)}
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="ms-auto inline-flex size-7 items-center justify-center rounded-md text-tertiary-alt hover:bg-surface-raised hover:text-foreground"
            aria-label={t(I18nKey.COMMON$CLEAR_SELECTION)}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
