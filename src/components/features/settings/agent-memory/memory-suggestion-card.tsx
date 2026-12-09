import React from "react";
import { Check, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BrandButton } from "#/components/features/settings/brand-button";
import { I18nKey } from "#/i18n/declaration";
import { useAgentMemoryStore } from "#/stores/agent-memory-store";
import type { AgentMemorySuggestion } from "#/types/agent-memory";
import {
  displaySuccessToast,
  displayWarningToast,
} from "#/utils/custom-toast-handlers";
import { cn } from "#/utils/utils";
import { MemoryCategoryBadge } from "./memory-category-badge";

interface MemorySuggestionCardProps {
  suggestion: AgentMemorySuggestion;
  variant?: "inline" | "settings";
}

export function MemorySuggestionCard({
  suggestion,
  variant = "settings",
}: MemorySuggestionCardProps) {
  const { t } = useTranslation("openhands");
  const registerSuggestion = useAgentMemoryStore(
    (state) => state.registerSuggestion,
  );
  const acceptSuggestion = useAgentMemoryStore(
    (state) => state.acceptSuggestion,
  );
  const dismissSuggestion = useAgentMemoryStore(
    (state) => state.dismissSuggestion,
  );
  const handled = useAgentMemoryStore((state) =>
    state.isSuggestionHandled(suggestion.key),
  );

  React.useEffect(() => {
    registerSuggestion(suggestion);
  }, [registerSuggestion, suggestion]);

  if (handled) return null;

  const handleAccept = () => {
    const result = acceptSuggestion(suggestion.key);
    if (result === "saved" || result === "updated") {
      displaySuccessToast(t(I18nKey.AGENT_MEMORY$SUGGESTION_SAVED));
    } else if (result === "missing") {
      displayWarningToast(t(I18nKey.AGENT_MEMORY$SUGGESTION_DUPLICATE));
    }
  };

  return (
    <section
      data-testid="agent-memory-suggestion"
      className={cn(
        "relative flex flex-col gap-3 rounded-xl border border-info/30 bg-info/5 p-3 text-start",
        variant === "inline" ? "my-2 max-w-3xl" : "w-full",
      )}
    >
      <header className="flex items-start gap-2 pe-6">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-info-soft text-info-soft-foreground">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-5 text-contrast">
            {t(I18nKey.AGENT_MEMORY$SUGGESTION_CARD_TITLE)}
          </h3>
          <p className="text-xs leading-5 text-muted">
            {t(I18nKey.AGENT_MEMORY$SUGGESTION_CARD_DESCRIPTION)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => dismissSuggestion(suggestion.key)}
          aria-label={t(I18nKey.AGENT_MEMORY$DISMISS_SUGGESTION)}
          className="absolute end-2 top-2 rounded-full p-1 text-muted transition-colors hover:bg-tertiary hover:text-contrast"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>

      <div className="flex flex-col gap-1.5 rounded-lg border border-border-subtle bg-base-secondary p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-contrast">
            {suggestion.title || suggestion.content.split("\n")[0].slice(0, 80)}
          </span>
          <MemoryCategoryBadge category={suggestion.category} />
        </div>
        <p className="whitespace-pre-wrap text-sm leading-6 text-contrast/90">
          {suggestion.content}
        </p>
      </div>

      <div className="flex items-center justify-end gap-2">
        <BrandButton
          type="button"
          variant="secondary"
          onClick={() => dismissSuggestion(suggestion.key)}
        >
          {t(I18nKey.AGENT_MEMORY$DISMISS_SUGGESTION)}
        </BrandButton>
        <BrandButton
          type="button"
          variant="primary"
          onClick={handleAccept}
          startContent={<Check className="size-4" aria-hidden />}
        >
          {t(I18nKey.AGENT_MEMORY$ACCEPT_SUGGESTION)}
        </BrandButton>
      </div>
    </section>
  );
}
