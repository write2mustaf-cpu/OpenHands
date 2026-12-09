import { Copy, Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import type { AgentMemoryEntry } from "#/types/agent-memory";
import { ToggleSwitch } from "#/ui/toggle-switch";
import { cn } from "#/utils/utils";
import { MemoryCategoryBadge } from "./memory-category-badge";

interface MemoryCardProps {
  memory: AgentMemoryEntry;
  selected: boolean;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

function displayTitle(memory: AgentMemoryEntry): string {
  if (memory.title.trim()) return memory.title.trim();
  return memory.content.trim().split("\n")[0]?.slice(0, 90) ?? "";
}

export function MemoryCard({
  memory,
  selected,
  onSelect,
  onToggle,
  onEdit,
  onDuplicate,
  onDelete,
}: MemoryCardProps) {
  const { t, i18n } = useTranslation("openhands");
  const updated = new Date(memory.updatedAt);
  const updatedLabel = Number.isNaN(updated.getTime())
    ? ""
    : new Intl.DateTimeFormat(i18n.language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(updated);

  return (
    <article
      data-testid={`agent-memory-card-${memory.id}`}
      className={cn(
        "group flex flex-col gap-2 rounded-xl border p-3 transition-colors",
        selected
          ? "border-primary/50 bg-primary/5"
          : "border-border bg-base-secondary hover:bg-surface-raised",
        !memory.enabled && "opacity-65",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onSelect}
          className="min-w-0 flex-1 text-start"
        >
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="line-clamp-1 min-w-0 text-sm font-semibold leading-5 text-contrast">
              {displayTitle(memory)}
            </span>
            <MemoryCategoryBadge category={memory.category} />
          </span>
          {memory.description ? (
            <span className="mt-0.5 line-clamp-1 block text-xs leading-5 text-muted">
              {memory.description}
            </span>
          ) : null}
          <span className="mt-1 line-clamp-2 block whitespace-pre-wrap text-xs leading-5 text-contrast/80">
            {memory.content}
          </span>
        </button>
        <ToggleSwitch
          enabled={memory.enabled}
          label={t(
            memory.enabled
              ? I18nKey.AGENT_MEMORY$ACTIVE
              : I18nKey.AGENT_MEMORY$DISABLED,
          )}
          onToggle={() => onToggle(!memory.enabled)}
          className="mt-0.5"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-2xs text-tertiary-light">
          {updatedLabel
            ? t(I18nKey.AGENT_MEMORY$LAST_UPDATED, { time: updatedLabel })
            : ""}
          {memory.scope ? ` · ${memory.scope}` : ""}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onEdit}
            aria-label={t(I18nKey.BUTTON$EDIT)}
            title={t(I18nKey.BUTTON$EDIT)}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-tertiary hover:text-contrast"
          >
            <Pencil className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            aria-label={t(I18nKey.BUTTON$DUPLICATE)}
            title={t(I18nKey.BUTTON$DUPLICATE)}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-tertiary hover:text-contrast"
          >
            <Copy className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={t(I18nKey.BUTTON$DELETE)}
            title={t(I18nKey.BUTTON$DELETE)}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-danger-soft hover:text-danger-soft-foreground"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}
