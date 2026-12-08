import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { Suggestions } from "#/components/features/suggestions/suggestions";
import { I18nKey } from "#/i18n/declaration";
import { SUGGESTIONS } from "#/utils/suggestions";
import { useConversationStore } from "#/stores/conversation-store";
import OpenHandsLogo from "#/assets/branding/openhands-logo-white.svg?react";

interface ChatSuggestionsProps {
  onSuggestionsClick: (value: string) => void;
}

export function ChatSuggestions({ onSuggestionsClick }: ChatSuggestionsProps) {
  const { t } = useTranslation("openhands");
  const { shouldHideSuggestions } = useConversationStore();

  return (
    <AnimatePresence>
      {!shouldHideSuggestions && (
        <motion.div
          data-testid="chat-suggestions"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: "easeInOut" }}
          className="pointer-events-none absolute inset-x-0 bottom-36 top-0 flex flex-col items-center justify-center px-4"
        >
          {/* The overlay spans the chat body; only its content takes clicks, so
            a session group above it stays usable. */}
          <div className="flex w-full flex-col items-center p-4">
            <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-logo shadow-sm">
              <OpenHandsLogo className="h-6 w-auto" aria-hidden />
            </span>
            <span className="pb-6 text-center text-2xl font-medium leading-tight text-contrast sm:text-3xl">
              {t(I18nKey.LANDING$TITLE)}
            </span>
          </div>
          <div className="pointer-events-auto">
            <Suggestions
              suggestions={Object.entries(SUGGESTIONS.repo)
                .slice(0, 4)
                .map(([label, value]) => ({
                  label,
                  value,
                }))}
              onSuggestionClick={onSuggestionsClick}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
