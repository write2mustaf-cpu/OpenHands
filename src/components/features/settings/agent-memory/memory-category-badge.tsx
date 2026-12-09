import {
  FolderKanban,
  ListTodo,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import type { AgentMemoryCategory } from "#/types/agent-memory";
import { agentMemoryCategoryLabelKey } from "#/utils/agent-memory-context";
import { cn } from "#/utils/utils";

const CATEGORY_ICON_CLASS: Record<AgentMemoryCategory, string> = {
  permanent: "text-info",
  preference: "text-warning",
  project: "text-status-success",
  task: "text-contrast",
  note: "text-muted",
};

function CategoryIcon({ category }: { category: AgentMemoryCategory }) {
  const className = cn("size-3.5 shrink-0", CATEGORY_ICON_CLASS[category]);
  switch (category) {
    case "permanent":
      return <ShieldCheck className={className} aria-hidden />;
    case "preference":
      return <SlidersHorizontal className={className} aria-hidden />;
    case "project":
      return <FolderKanban className={className} aria-hidden />;
    case "task":
      return <ListTodo className={className} aria-hidden />;
    case "note":
      return <StickyNote className={className} aria-hidden />;
  }
}

export function MemoryCategoryBadge({
  category,
  className,
}: {
  category: AgentMemoryCategory;
  className?: string;
}) {
  const { t } = useTranslation("openhands");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-border-subtle bg-tertiary px-2 py-0.5 text-2xs font-medium leading-4 text-muted",
        className,
      )}
    >
      <CategoryIcon category={category} />
      {t(agentMemoryCategoryLabelKey(category))}
    </span>
  );
}

export function memoryCategoryHintKey(category: AgentMemoryCategory): I18nKey {
  switch (category) {
    case "permanent":
      return I18nKey.AGENT_MEMORY$CATEGORY_PERMANENT_HINT;
    case "preference":
      return I18nKey.AGENT_MEMORY$CATEGORY_PREFERENCE_HINT;
    case "project":
      return I18nKey.AGENT_MEMORY$CATEGORY_PROJECT_HINT;
    case "task":
      return I18nKey.AGENT_MEMORY$CATEGORY_TASK_HINT;
    case "note":
      return I18nKey.AGENT_MEMORY$CATEGORY_NOTE_HINT;
  }
}
