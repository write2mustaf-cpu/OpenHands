import React from "react";
import {
  Brain,
  ChevronDown,
  Eye,
  Lock,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { BrandButton } from "#/components/features/settings/brand-button";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { SettingsSwitch } from "#/components/features/settings/settings-switch";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { ModalCloseButton } from "#/components/shared/modals/modal-close-button";
import { I18nKey } from "#/i18n/declaration";
import { useAgentMemoryStore } from "#/stores/agent-memory-store";
import {
  AGENT_MEMORY_CATEGORIES,
  AGENT_MEMORY_LIMITS,
  type AgentMemoryCategory,
  type AgentMemoryEntry,
} from "#/types/agent-memory";
import {
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";
import {
  formControlInlineInputClassName,
  formControlMultilineFieldClassName,
  formControlSettingsFieldClassName,
  formControlShellClassName,
} from "#/utils/form-control-classes";
import {
  agentMemoryCategoryLabelKey,
  buildAgentMemoryContext,
} from "#/utils/agent-memory-context";
import { matchesSearchText } from "#/utils/search-normalization";
import { statusToneBadgeClassName } from "#/utils/status-tone-classes";
import { cn } from "#/utils/utils";
import { MemoryCard } from "./memory-card";
import {
  MemoryCategoryBadge,
  memoryCategoryHintKey,
} from "./memory-category-badge";
import { MemorySuggestionCard } from "./memory-suggestion-card";

interface MemoryDraft {
  id?: string;
  title: string;
  description: string;
  content: string;
  category: AgentMemoryCategory;
  scope: string;
  enabled: boolean;
}

type CategoryFilter = "all" | AgentMemoryCategory;

const EMPTY_DRAFT: MemoryDraft = {
  title: "",
  description: "",
  content: "",
  category: "permanent",
  scope: "",
  enabled: true,
};

function toDraft(memory: AgentMemoryEntry): MemoryDraft {
  return {
    id: memory.id,
    title: memory.title,
    description: memory.description,
    content: memory.content,
    category: memory.category,
    scope: memory.scope,
    enabled: memory.enabled,
  };
}

function formatTimestamp(value: string | null, locale: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function AgentMemorySettings() {
  const { t, i18n } = useTranslation("openhands");
  const memories = useAgentMemoryStore((state) => state.memories);
  const suggestions = useAgentMemoryStore((state) => state.suggestions);
  const settings = useAgentMemoryStore((state) => state.settings);
  const revision = useAgentMemoryStore((state) => state.revision);
  const lastSavedAt = useAgentMemoryStore((state) => state.lastSavedAt);
  const lastSavedRevision = useAgentMemoryStore(
    (state) => state.lastSavedRevision,
  );
  const addMemory = useAgentMemoryStore((state) => state.addMemory);
  const updateMemory = useAgentMemoryStore((state) => state.updateMemory);
  const deleteMemory = useAgentMemoryStore((state) => state.deleteMemory);
  const toggleMemory = useAgentMemoryStore((state) => state.toggleMemory);
  const duplicateMemory = useAgentMemoryStore((state) => state.duplicateMemory);
  const clearAllMemories = useAgentMemoryStore(
    (state) => state.clearAllMemories,
  );
  const setEnabled = useAgentMemoryStore((state) => state.setEnabled);
  const setAutoSave = useAgentMemoryStore((state) => state.setAutoSave);
  const saveNow = useAgentMemoryStore((state) => state.saveNow);

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] =
    React.useState<CategoryFilter>("all");
  const [draft, setDraft] = React.useState<MemoryDraft | null>(null);
  const [contentError, setContentError] = React.useState(false);
  const [deleteTarget, setDeleteTarget] =
    React.useState<AgentMemoryEntry | null>(null);
  const [isClearingAll, setIsClearingAll] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);

  const activeCount = memories.filter((memory) => memory.enabled).length;
  const isUnsaved = revision !== lastSavedRevision;
  const savedLabel = formatTimestamp(lastSavedAt, i18n.language);

  const preview = React.useMemo(
    () =>
      settings.enabled
        ? buildAgentMemoryContext({ memories, revision })
        : { text: "", revision, includedIds: [] },
    [memories, revision, settings.enabled],
  );

  React.useEffect(() => {
    if (!settings.autoSave || !isUnsaved) return undefined;
    const timer = window.setTimeout(() => {
      saveNow();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [isUnsaved, saveNow, settings.autoSave]);

  const filteredMemories = React.useMemo(() => {
    return memories.filter((memory) => {
      if (categoryFilter !== "all" && memory.category !== categoryFilter) {
        return false;
      }
      if (!search.trim()) return true;
      return matchesSearchText(
        [
          memory.title,
          memory.description,
          memory.content,
          memory.scope,
          memory.category,
          t(agentMemoryCategoryLabelKey(memory.category)),
        ],
        search,
      );
    });
  }, [categoryFilter, memories, search, t]);

  const startCreate = () => {
    setDraft({ ...EMPTY_DRAFT });
    setContentError(false);
  };

  const startEdit = (memory: AgentMemoryEntry) => {
    setDraft(toDraft(memory));
    setContentError(false);
  };

  const handleSave = () => {
    if (!draft) return;
    if (!draft.content.trim()) {
      setContentError(true);
      return;
    }
    if (draft.id) {
      updateMemory(draft.id, {
        title: draft.title,
        description: draft.description,
        content: draft.content,
        category: draft.category,
        scope: draft.scope,
        enabled: draft.enabled,
      });
    } else {
      const id = addMemory({
        title: draft.title,
        description: draft.description,
        content: draft.content,
        category: draft.category,
        scope: draft.scope,
        enabled: draft.enabled,
      });
      setDraft((current) => (current ? { ...current, id } : current));
    }
    setContentError(false);
    if (!settings.autoSave) {
      saveNow();
    }
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    deleteMemory(deleteTarget.id);
    if (draft?.id === deleteTarget.id) setDraft(null);
    setDeleteTarget(null);
  };

  const handleClearAll = () => {
    clearAllMemories();
    setDraft(null);
    setIsClearingAll(false);
  };

  const handleManualSave = () => {
    if (saveNow()) {
      displaySuccessToast(t(I18nKey.AGENT_MEMORY$SAVED));
    } else {
      displayErrorToast(t(I18nKey.AGENT_MEMORY$SAVE_ERROR));
    }
  };

  return (
    <div
      data-testid="agent-memory-settings"
      className="flex w-full max-w-5xl flex-col gap-4"
    >
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-base-secondary p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Brain className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold leading-7 text-contrast">
              {t(I18nKey.AGENT_MEMORY$TITLE)}
            </h2>
            <p className="mt-0.5 text-sm leading-6 text-muted">
              {t(I18nKey.AGENT_MEMORY$SUBTITLE)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <SettingsSwitch
              testId="agent-memory-enabled"
              isToggled={settings.enabled}
              onToggle={setEnabled}
            >
              {t(I18nKey.AGENT_MEMORY$ENABLED_LABEL)}
            </SettingsSwitch>
            <span className="text-2xs text-tertiary-light">
              {settings.enabled
                ? t(I18nKey.AGENT_MEMORY$ACTIVE_COUNT, {
                    count: activeCount,
                  })
                : t(I18nKey.AGENT_MEMORY$STATUS_OFF)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-tertiary px-2.5 py-1 text-xs font-medium text-contrast">
            {t(I18nKey.AGENT_MEMORY$ACTIVE_COUNT, { count: activeCount })}
          </span>
          <span className="rounded-full bg-tertiary px-2.5 py-1 text-xs text-muted">
            {t(I18nKey.AGENT_MEMORY$TOTAL_COUNT, { count: memories.length })}
          </span>
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs",
              isUnsaved
                ? statusToneBadgeClassName.warning
                : statusToneBadgeClassName.success,
            )}
          >
            {isUnsaved
              ? t(I18nKey.AGENT_MEMORY$STATUS_UNSAVED)
              : savedLabel
                ? t(I18nKey.AGENT_MEMORY$STATUS_SAVED, {
                    time: savedLabel,
                  })
                : t(I18nKey.AGENT_MEMORY$STATUS_READY)}
          </span>
          <span className="flex-1" />
          <SettingsSwitch
            testId="agent-memory-auto-save"
            isToggled={settings.autoSave}
            onToggle={setAutoSave}
          >
            {t(I18nKey.AGENT_MEMORY$AUTO_SAVE)}
          </SettingsSwitch>
          <BrandButton
            testId="agent-memory-save-now"
            type="button"
            variant="secondary"
            onClick={handleManualSave}
            startContent={<Save className="size-4" aria-hidden />}
          >
            {t(I18nKey.AGENT_MEMORY$SAVE_NOW)}
          </BrandButton>
        </div>
      </section>

      {suggestions.length > 0 ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-border bg-base-secondary p-4">
          <div className="flex items-start gap-2">
            <Sparkles
              className="mt-0.5 size-4 shrink-0 text-info"
              aria-hidden
            />
            <div>
              <h3 className="text-sm font-semibold text-contrast">
                {t(I18nKey.AGENT_MEMORY$SUGGESTIONS_TITLE)}
              </h3>
              <p className="text-xs leading-5 text-muted">
                {t(I18nKey.AGENT_MEMORY$SUGGESTIONS_DESCRIPTION)}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {suggestions.map((suggestion) => (
              <MemorySuggestionCard
                key={suggestion.key}
                suggestion={suggestion}
              />
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-base-secondary p-3 sm:p-4">
          <div className="flex items-center gap-2">
            <div className={cn(formControlShellClassName, "flex-1")}>
              <Search className="ms-3 size-4 shrink-0 text-muted" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label={t(I18nKey.AGENT_MEMORY$SEARCH_PLACEHOLDER)}
                placeholder={t(I18nKey.AGENT_MEMORY$SEARCH_PLACEHOLDER)}
                dir="auto"
                className={formControlInlineInputClassName}
              />
            </div>
            <BrandButton
              testId="agent-memory-new"
              type="button"
              variant="primary"
              onClick={startCreate}
              startContent={<Plus className="size-4" aria-hidden />}
            >
              {t(I18nKey.AGENT_MEMORY$NEW_MEMORY)}
            </BrandButton>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <FilterChip
              active={categoryFilter === "all"}
              onClick={() => setCategoryFilter("all")}
            >
              {t(I18nKey.AGENT_MEMORY$FILTER_ALL)}
            </FilterChip>
            {AGENT_MEMORY_CATEGORIES.map((category) => (
              <FilterChip
                key={category}
                active={categoryFilter === category}
                onClick={() => setCategoryFilter(category)}
              >
                {t(agentMemoryCategoryLabelKey(category))}
              </FilterChip>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            {filteredMemories.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center">
                <Brain className="size-7 text-muted" aria-hidden />
                <p className="text-sm font-medium text-contrast">
                  {search || categoryFilter !== "all"
                    ? t(I18nKey.AGENT_MEMORY$EMPTY_SEARCH)
                    : t(I18nKey.AGENT_MEMORY$EMPTY_TITLE)}
                </p>
                {!search && categoryFilter === "all" ? (
                  <p className="max-w-sm text-xs leading-5 text-muted">
                    {t(I18nKey.AGENT_MEMORY$EMPTY_DESCRIPTION)}
                  </p>
                ) : null}
              </div>
            ) : (
              filteredMemories.map((memory) => (
                <MemoryCard
                  key={memory.id}
                  memory={memory}
                  selected={draft?.id === memory.id}
                  onSelect={() => startEdit(memory)}
                  onToggle={(enabled) => toggleMemory(memory.id, enabled)}
                  onEdit={() => startEdit(memory)}
                  onDuplicate={() => {
                    const id = duplicateMemory(memory.id);
                    if (id) {
                      const duplicate = useAgentMemoryStore
                        .getState()
                        .memories.find((entry) => entry.id === id);
                      if (duplicate) startEdit(duplicate);
                    }
                  }}
                  onDelete={() => setDeleteTarget(memory)}
                />
              ))
            )}
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-base-secondary p-3 sm:p-4">
          {draft ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold leading-6 text-contrast">
                    {draft.id
                      ? t(I18nKey.AGENT_MEMORY$EDITOR_EDIT_TITLE)
                      : t(I18nKey.AGENT_MEMORY$EDITOR_NEW_TITLE)}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <MemoryCategoryBadge category={draft.category} />
                    {draft.id ? (
                      <span className="text-2xs text-tertiary-light">
                        {t(I18nKey.AGENT_MEMORY$LAST_UPDATED, {
                          time: formatTimestamp(
                            memories.find((memory) => memory.id === draft.id)
                              ?.updatedAt ?? null,
                            i18n.language,
                          ),
                        })}
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-full p-1 text-muted transition-colors hover:bg-tertiary hover:text-contrast"
                  aria-label={t(I18nKey.BUTTON$CLOSE)}
                  title={t(I18nKey.BUTTON$CLOSE)}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              <SettingsInput
                testId="agent-memory-title-input"
                label={t(I18nKey.AGENT_MEMORY$TITLE_LABEL)}
                type="text"
                value={draft.title}
                onChange={(value) =>
                  setDraft((current) =>
                    current ? { ...current, title: value } : current,
                  )
                }
                placeholder={t(I18nKey.AGENT_MEMORY$TITLE_PLACEHOLDER)}
                inputDir="auto"
                maxLength={AGENT_MEMORY_LIMITS.title}
                showOptionalTag
              />

              <SettingsInput
                testId="agent-memory-description-input"
                label={t(I18nKey.AGENT_MEMORY$DESCRIPTION_LABEL)}
                type="text"
                value={draft.description}
                onChange={(value) =>
                  setDraft((current) =>
                    current ? { ...current, description: value } : current,
                  )
                }
                placeholder={t(I18nKey.AGENT_MEMORY$DESCRIPTION_PLACEHOLDER)}
                inputDir="auto"
                maxLength={AGENT_MEMORY_LIMITS.description}
                showOptionalTag
              />

              <label className="flex flex-col gap-2.5">
                <span className="text-sm">
                  {t(I18nKey.AGENT_MEMORY$CATEGORY_LABEL)}
                </span>
                <div className="relative">
                  <select
                    data-testid="agent-memory-category-select"
                    value={draft.category}
                    onChange={(event) =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              category: event.target
                                .value as AgentMemoryCategory,
                            }
                          : current,
                      )
                    }
                    className={cn(
                      formControlSettingsFieldClassName,
                      "appearance-none pe-9",
                    )}
                  >
                    {AGENT_MEMORY_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {t(agentMemoryCategoryLabelKey(category))}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                    aria-hidden
                  />
                </div>
                <span className="text-xs leading-5 text-muted">
                  {t(memoryCategoryHintKey(draft.category))}
                </span>
              </label>

              {draft.category === "project" || draft.category === "task" ? (
                <SettingsInput
                  testId="agent-memory-scope-input"
                  label={t(I18nKey.AGENT_MEMORY$SCOPE_LABEL)}
                  type="text"
                  value={draft.scope}
                  onChange={(value) =>
                    setDraft((current) =>
                      current ? { ...current, scope: value } : current,
                    )
                  }
                  placeholder={t(I18nKey.AGENT_MEMORY$SCOPE_PLACEHOLDER)}
                  inputDir="ltr"
                  maxLength={AGENT_MEMORY_LIMITS.scope}
                  hint={t(I18nKey.AGENT_MEMORY$SCOPE_HINT)}
                  showOptionalTag
                />
              ) : null}

              <label className="flex flex-col gap-2.5">
                <span className="flex items-center justify-between gap-2 text-sm">
                  <span>{t(I18nKey.AGENT_MEMORY$CONTENT_LABEL)}</span>
                  <span className="text-2xs text-tertiary-light">
                    {t(I18nKey.AGENT_MEMORY$CHAR_COUNT, {
                      count: draft.content.length,
                    })}
                  </span>
                </span>
                <textarea
                  data-testid="agent-memory-content-input"
                  value={draft.content}
                  onChange={(event) => {
                    setContentError(false);
                    setDraft((current) =>
                      current
                        ? { ...current, content: event.target.value }
                        : current,
                    );
                  }}
                  placeholder={t(I18nKey.AGENT_MEMORY$CONTENT_PLACEHOLDER)}
                  dir="auto"
                  maxLength={AGENT_MEMORY_LIMITS.content}
                  rows={12}
                  className={cn(
                    formControlMultilineFieldClassName,
                    "min-h-48 resize-y",
                    contentError && "border-feedback-error",
                  )}
                />
                {contentError ? (
                  <span className="text-xs text-feedback-error">
                    {t(I18nKey.AGENT_MEMORY$CONTENT_REQUIRED)}
                  </span>
                ) : null}
              </label>

              <SettingsSwitch
                testId="agent-memory-item-enabled"
                isToggled={draft.enabled}
                onToggle={(enabled) =>
                  setDraft((current) =>
                    current ? { ...current, enabled } : current,
                  )
                }
              >
                {t(I18nKey.AGENT_MEMORY$ACTIVE)}
              </SettingsSwitch>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {draft.id ? (
                    <>
                      <BrandButton
                        type="button"
                        variant="ghost-danger"
                        onClick={() => {
                          const memory = memories.find(
                            (entry) => entry.id === draft.id,
                          );
                          if (memory) setDeleteTarget(memory);
                        }}
                        startContent={<Trash2 className="size-4" aria-hidden />}
                      >
                        {t(I18nKey.BUTTON$DELETE)}
                      </BrandButton>
                      <BrandButton
                        type="button"
                        variant="tertiary"
                        onClick={() => {
                          if (!draft.id) return;
                          const id = duplicateMemory(draft.id);
                          const duplicate = useAgentMemoryStore
                            .getState()
                            .memories.find((entry) => entry.id === id);
                          if (duplicate) startEdit(duplicate);
                        }}
                      >
                        {t(I18nKey.BUTTON$DUPLICATE)}
                      </BrandButton>
                    </>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <BrandButton
                    type="button"
                    variant="secondary"
                    onClick={() => setDraft(null)}
                  >
                    {t(I18nKey.BUTTON$CANCEL)}
                  </BrandButton>
                  <BrandButton
                    testId="agent-memory-save"
                    type="button"
                    variant="primary"
                    onClick={handleSave}
                  >
                    {t(I18nKey.AGENT_MEMORY$SAVE_MEMORY)}
                  </BrandButton>
                </div>
              </div>
            </>
          ) : (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-tertiary text-muted">
                <Brain className="size-6" aria-hidden />
              </span>
              <p className="max-w-sm text-sm font-medium text-contrast">
                {t(I18nKey.AGENT_MEMORY$SELECT_PLACEHOLDER)}
              </p>
              <BrandButton
                testId="agent-memory-new-empty"
                type="button"
                variant="secondary"
                onClick={startCreate}
                startContent={<Plus className="size-4" aria-hidden />}
              >
                {t(I18nKey.AGENT_MEMORY$NEW_MEMORY)}
              </BrandButton>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-border bg-base-secondary p-4">
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-tertiary text-muted">
            <Eye className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-contrast">
              {t(I18nKey.AGENT_MEMORY$PREVIEW_TITLE)}
            </h3>
            <p className="mt-0.5 text-xs leading-5 text-muted">
              {t(I18nKey.AGENT_MEMORY$PREVIEW_DESCRIPTION)}
            </p>
          </div>
          <BrandButton
            testId="agent-memory-preview-toggle"
            type="button"
            variant="secondary"
            onClick={() => setShowPreview((current) => !current)}
            aria-expanded={showPreview}
          >
            {showPreview
              ? t(I18nKey.AGENT_MEMORY$PREVIEW_HIDE)
              : t(I18nKey.AGENT_MEMORY$PREVIEW_SHOW)}
          </BrandButton>
        </div>
        {showPreview ? (
          <div className="mt-3 flex flex-col gap-2">
            <p className="text-xs text-muted">
              {t(I18nKey.AGENT_MEMORY$PREVIEW_STATS, {
                revision: preview.revision,
                count: preview.includedIds.length,
                chars: preview.text.length,
              })}
            </p>
            <pre
              data-testid="agent-memory-preview-text"
              className="max-h-80 overflow-auto rounded-xl border border-border bg-tertiary p-3 font-mono text-xs leading-5 whitespace-pre-wrap break-words text-contrast"
            >
              {preview.text || t(I18nKey.AGENT_MEMORY$PREVIEW_EMPTY)}
            </pre>
          </div>
        ) : null}
      </section>

      <section className="flex items-start gap-3 rounded-2xl border border-border bg-base-secondary p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-tertiary text-muted">
          <Lock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-contrast">
            {t(I18nKey.AGENT_MEMORY$PRIVACY_TITLE)}
          </h3>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            {t(I18nKey.AGENT_MEMORY$PRIVACY_DESCRIPTION)}
          </p>
        </div>
        <BrandButton
          type="button"
          variant="ghost-danger"
          onClick={() => setIsClearingAll(true)}
          isDisabled={memories.length === 0}
          startContent={<Trash2 className="size-4" aria-hidden />}
        >
          {t(I18nKey.AGENT_MEMORY$DELETE_ALL)}
        </BrandButton>
      </section>

      {deleteTarget ? (
        <ConfirmDialog
          title={t(I18nKey.AGENT_MEMORY$DELETE_CONFIRM_TITLE)}
          description={t(I18nKey.AGENT_MEMORY$DELETE_CONFIRM_DESCRIPTION)}
          confirmLabel={t(I18nKey.BUTTON$DELETE)}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      ) : null}

      {isClearingAll ? (
        <ConfirmDialog
          title={t(I18nKey.AGENT_MEMORY$DELETE_ALL_CONFIRM_TITLE)}
          description={t(I18nKey.AGENT_MEMORY$DELETE_ALL_CONFIRM_DESCRIPTION)}
          confirmLabel={t(I18nKey.BUTTON$DELETE)}
          onCancel={() => setIsClearingAll(false)}
          onConfirm={handleClearAll}
        />
      ) : null}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: React.PropsWithChildren<{ active: boolean; onClick: () => void }>) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs transition-colors",
        active
          ? "border-primary bg-primary/10 text-contrast"
          : "border-border bg-transparent text-muted hover:bg-tertiary hover:text-contrast",
      )}
    >
      {children}
    </button>
  );
}

function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("openhands");
  return (
    <ModalBackdrop onClose={onCancel} aria-label={title}>
      <section className="relative flex w-80 max-w-full flex-col gap-4 rounded-2xl border border-border bg-base-secondary p-5 shadow-xl sm:w-96">
        <ModalCloseButton onClose={onCancel} />
        <div className="flex items-start gap-3 pe-6">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-danger-soft-foreground">
            <Trash2 className="size-4" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-semibold leading-6 text-contrast">
              {title}
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <BrandButton type="button" variant="secondary" onClick={onCancel}>
            {t(I18nKey.BUTTON$CANCEL)}
          </BrandButton>
          <BrandButton
            testId="agent-memory-confirm-delete"
            type="button"
            variant="danger"
            onClick={onConfirm}
          >
            {confirmLabel}
          </BrandButton>
        </div>
      </section>
    </ModalBackdrop>
  );
}
