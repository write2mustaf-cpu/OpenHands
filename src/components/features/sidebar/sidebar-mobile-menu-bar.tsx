import { ChevronLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import {
  mobileTopBarIconButtonClassName,
  mobileTopBarIconClassName,
} from "#/utils/mobile-top-bar-icon-button-classes";
import { useNavigation } from "#/context/navigation-context";
import { getMobileTopBarState } from "#/utils/mobile-section-nav";
import { SidebarMobileMenuToggle } from "./sidebar-mobile-menu-toggle";

const MOBILE_TITLES: Array<{ prefix: string; key: I18nKey }> = [
  { prefix: "/conversations", key: I18nKey.SIDEBAR$CONVERSATIONS },
  { prefix: "/projects", key: I18nKey.PROJECTS$TITLE },
  { prefix: "/automations", key: I18nKey.FEATURED_AUTOMATIONS$SECTION_TITLE },
  { prefix: "/factories", key: I18nKey.FACTORIES$NAV_LABEL },
  { prefix: "/customize", key: I18nKey.NAV$CUSTOMIZE },
  { prefix: "/skills", key: I18nKey.NAV$CUSTOMIZE },
  { prefix: "/plugins", key: I18nKey.NAV$CUSTOMIZE },
  { prefix: "/mcp", key: I18nKey.NAV$CUSTOMIZE },
  { prefix: "/apps", key: I18nKey.NAV$CUSTOMIZE },
  { prefix: "/settings", key: I18nKey.SETTINGS$TITLE },
];

function getMobileTitleKey(pathname: string): I18nKey | null {
  return (
    MOBILE_TITLES.find(
      ({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )?.key ?? null
  );
}

export function SidebarMobileMenuBar() {
  const { t } = useTranslation("openhands");
  const { currentPath, navigate } = useNavigation();
  const topBar = getMobileTopBarState(currentPath);
  const titleKey =
    topBar.mode === "menu" ? getMobileTitleKey(currentPath) : null;

  return (
    <header
      className="flex md:hidden h-11 shrink-0 items-center gap-2 px-2.5"
      aria-label={t(I18nKey.SIDEBAR$NAVIGATION_LABEL)}
    >
      <SidebarMobileMenuToggle />
      {topBar.mode === "back" && topBar.backTo ? (
        <>
          <button
            type="button"
            data-testid="sidebar-mobile-back-button"
            onClick={() => navigate(topBar.backTo!)}
            aria-label={t(topBar.backLabelKey ?? I18nKey.COMMON$BACK)}
            className={mobileTopBarIconButtonClassName}
          >
            <ChevronLeft
              size={20}
              className={`${mobileTopBarIconClassName} rtl:rotate-180`}
              aria-hidden
              strokeWidth={2}
            />
          </button>
          {topBar.backLabelKey ? (
            <span className="min-w-0 truncate text-sm text-link">
              {t(topBar.backLabelKey)}
            </span>
          ) : null}
        </>
      ) : titleKey ? (
        <>
          <span className="pointer-events-none flex-1 truncate text-center text-sm font-semibold text-content">
            {t(titleKey)}
          </span>
          <span aria-hidden className="w-12 shrink-0" />
        </>
      ) : null}
    </header>
  );
}
