import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import BlockDrawerLeftIcon from "#/icons/block-drawer-left.svg?react";
import { cn } from "#/utils/utils";
import {
  mobileTopBarIconButtonClassName,
  mobileTopBarIconClassName,
} from "#/utils/mobile-top-bar-icon-button-classes";
import { useSidebarMobileNav } from "./sidebar-mobile-nav-context";

export function SidebarMobileMenuToggle() {
  const { t } = useTranslation("openhands");
  const { isOpen, toggle, toggleButtonRef } = useSidebarMobileNav();

  return (
    <button
      ref={toggleButtonRef}
      type="button"
      data-testid="sidebar-mobile-menu-toggle"
      onClick={toggle}
      aria-expanded={isOpen}
      aria-label={
        isOpen ? t(I18nKey.SIDEBAR$CLOSE_MENU) : t(I18nKey.SIDEBAR$OPEN_MENU)
      }
      data-button-3d="flat"
      className={cn(mobileTopBarIconButtonClassName, "text-contrast")}
    >
      <BlockDrawerLeftIcon
        className={cn(mobileTopBarIconClassName, "rtl:-scale-x-100")}
        aria-hidden
      />
    </button>
  );
}
