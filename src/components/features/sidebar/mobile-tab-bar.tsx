import {
  FolderKanban,
  LayoutGrid,
  MessageCircle,
  Settings,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { NavigationLink } from "#/components/shared/navigation-link";
import { CUSTOMIZE_PATH } from "#/hooks/use-pinned-home-route";
import { useModalOpenCount } from "#/hooks/use-modal-open-count";
import { PROJECTS_PATH } from "#/utils/project-paths";
import { hapticFeedback } from "#/utils/haptics";

const TAB_ICON_SIZE = 22;

const TABS = [
  {
    to: "/conversations",
    labelKey: I18nKey.SIDEBAR$NEW_CHAT,
    Icon: MessageCircle,
    testId: "mobile-tab-chats",
  },
  {
    to: PROJECTS_PATH,
    labelKey: I18nKey.PROJECTS$TITLE,
    Icon: FolderKanban,
    testId: "mobile-tab-projects",
  },
  {
    to: CUSTOMIZE_PATH,
    labelKey: I18nKey.NAV$CUSTOMIZE,
    Icon: LayoutGrid,
    testId: "mobile-tab-customize",
  },
  {
    to: "/settings",
    labelKey: I18nKey.SETTINGS$TITLE,
    Icon: Settings,
    testId: "mobile-tab-settings",
  },
] as const;

/**
 * iOS-style bottom tab bar for the phone layout. Hidden on desktop, where the
 * sidebar rail already owns navigation.
 */
export function MobileTabBar() {
  const { t } = useTranslation("openhands");
  const modalOpen = useModalOpenCount() > 0;

  if (modalOpen) return null;

  return (
    <nav
      data-testid="mobile-tab-bar"
      aria-label={t(I18nKey.SIDEBAR$NAVIGATION_LABEL)}
      className="flex shrink-0 md:hidden"
    >
      {TABS.map(({ to, labelKey, Icon, testId }) => (
        <NavigationLink
          key={to}
          to={to}
          data-testid={testId}
          onClick={() => hapticFeedback("light")}
        >
          <Icon size={TAB_ICON_SIZE} strokeWidth={1.8} aria-hidden />
          <span>{t(labelKey)}</span>
        </NavigationLink>
      ))}
    </nav>
  );
}
