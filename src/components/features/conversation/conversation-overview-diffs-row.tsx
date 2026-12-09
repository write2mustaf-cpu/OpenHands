import { LuFileDiff } from "react-icons/lu";
import { useTranslation } from "react-i18next";
import { useConversationOverviewGitDiffStats } from "#/hooks/use-conversation-overview-git-diff-stats";
import { useSelectConversationTab } from "#/hooks/use-select-conversation-tab";
import { I18nKey } from "#/i18n/declaration";
import { useConversationOverviewDrawerOptional } from "./conversation-overview-drawer-context";

const CHANGES_BUTTON_CLASSNAME =
  "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer border-0 bg-transparent text-start";

export function ConversationOverviewDiffsRow() {
  const { t } = useTranslation("openhands");
  const { navigateToChanges } = useSelectConversationTab();
  const overviewDrawer = useConversationOverviewDrawerOptional();
  const { additions, deletions, isLoading } =
    useConversationOverviewGitDiffStats();

  const handleOpenChanges = () => {
    overviewDrawer?.closeDrawer();
    navigateToChanges();
  };

  return (
    <li className="flex items-center rounded-md transition-colors hover:bg-contrast/5">
      <button
        type="button"
        data-testid="conversation-overview-diffs"
        aria-label={t(I18nKey.CONVERSATION$OVERVIEW_OPEN_CHANGES)}
        onClick={handleOpenChanges}
        className={CHANGES_BUTTON_CLASSNAME}
      >
        <LuFileDiff className="size-4 shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm text-foreground">
          {t(I18nKey.COMMON$CHANGES)}
        </span>
      </button>

      <span className="me-2 flex h-6 min-w-6 shrink-0 items-center justify-center">
        {isLoading ? (
          <span className="text-sm tabular-nums text-muted">…</span>
        ) : (
          <span className="flex items-center gap-1.5 text-sm tabular-nums">
            <span
              data-testid="conversation-overview-diffs-additions"
              className="text-status-success"
            >
              {t(I18nKey.CONVERSATION$OVERVIEW_DIFF_ADDITIONS, {
                count: additions.toLocaleString(),
              })}
            </span>
            <span
              data-testid="conversation-overview-diffs-deletions"
              className="text-status-error"
            >
              {t(I18nKey.CONVERSATION$OVERVIEW_DIFF_DELETIONS, {
                count: deletions.toLocaleString(),
              })}
            </span>
          </span>
        )}
      </span>
    </li>
  );
}
