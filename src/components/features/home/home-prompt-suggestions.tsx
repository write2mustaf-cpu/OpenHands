import { ArrowUpRight, Code2, Sparkles, TerminalSquare } from "lucide-react";
import { useTranslation } from "react-i18next";

import { I18nKey } from "#/i18n/declaration";
import { useConversationStore } from "#/stores/conversation-store";
import { cn } from "#/utils/utils";

const SUGGESTIONS = [
  {
    key: I18nKey.SUGGESTIONS$TODO_APP,
    Icon: Code2,
  },
  {
    key: I18nKey.SUGGESTIONS$HACKER_NEWS,
    Icon: TerminalSquare,
  },
  {
    key: I18nKey.SUGGESTIONS$HELLO_WORLD,
    Icon: Sparkles,
  },
] as const;

export function HomePromptSuggestions({ hidden }: { hidden?: boolean }) {
  const { t } = useTranslation("openhands");
  const setMessageToSend = useConversationStore(
    (state) => state.setMessageToSend,
  );

  return (
    <div
      data-testid="home-prompt-suggestions"
      className={cn(
        "grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-3",
        hidden && "hidden",
      )}
    >
      {SUGGESTIONS.map(({ key, Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => setMessageToSend(t(key), "home")}
          className="group flex min-h-16 items-center gap-3 rounded-2xl border border-border/80 bg-surface/70 p-3 text-start shadow-sm backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent transition-colors group-hover:bg-accent/15">
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="line-clamp-2 flex-1 text-balance text-sm font-medium leading-6 text-content">
            {t(key)}
          </span>
          <ArrowUpRight
            className="size-4 shrink-0 text-text-tertiary opacity-60 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100 rtl:-scale-x-100"
            aria-hidden
          />
        </button>
      ))}
    </div>
  );
}
