import { useTranslation } from "react-i18next";
import { Blocks, ExternalLink } from "lucide-react";
import { CompactSectionNavigation } from "#/components/shared/compact-section-navigation";
import { useNavigation } from "#/context/navigation-context";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";
import SkillsIcon from "#/icons/skills.svg?react";
import ServerProcessIcon from "#/icons/server-process.svg?react";
import { BackendSyncedSettingsBadge } from "#/components/features/settings/backend-synced-settings-badge";
import {
  SIDEBAR_ROW_INTERACTIVE_CLASS,
  sidebarNavRowClassName,
} from "#/components/features/sidebar/sidebar-layout";
import { I18nKey } from "#/i18n/declaration";
import { useActiveBackendContext } from "#/contexts/active-backend-context";
import { isNoBackend } from "#/api/backend-registry/active-store";
import { useCloudMcpSettingsUrl } from "#/hooks/use-cloud-mcp-settings-url";

/**
 * The Skills item points to a cloud-hosted page; so does the MCP Servers item
 * on an OpenHands Enterprise instance with organization MCP servers on.
 */
const CLOUD_LINKED_EXTENSION_PATH = "/skills";
/** Backend-installed artifacts are not available on Cloud backends yet. */
const CLOUD_HIDDEN_EXTENSION_PATHS = new Set(["/plugins", "/apps"]);

export interface ExtensionNavItem {
  to: string;
  label: string;
  labelKey: I18nKey;
  icon: React.ReactElement;
  end?: boolean;
  comingSoon?: boolean;
}

/**
 * Falls back to the English label when a test or a missing locale returns the
 * key itself, so the navigation never renders raw `I18nKey` identifiers.
 */
export function localizedExtensionLabel(
  t: (key: I18nKey) => string,
  item: ExtensionNavItem,
): string {
  const translated = t(item.labelKey);
  return translated === item.labelKey ? item.label : translated;
}

export const EXTENSIONS_NAV_ITEMS: ExtensionNavItem[] = [
  {
    to: "/mcp",
    label: "MCP Servers",
    labelKey: I18nKey.SETTINGS$AGENT_PROFILE_MCP,
    icon: <ServerProcessIcon width={16} height={16} />,
    end: true,
  },
  {
    to: "/skills",
    label: "Skills",
    labelKey: I18nKey.SETTINGS$SKILLS_TITLE,
    icon: <SkillsIcon width={16} height={16} aria-hidden="true" />,
    end: true,
  },
  {
    to: "/plugins",
    label: "Plugins",
    labelKey: I18nKey.SETTINGS$PLUGINS_TITLE,
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        width={16}
        height={16}
        aria-hidden="true"
      >
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
    ),
    end: true,
  },
  {
    to: "/apps",
    label: "Apps",
    labelKey: I18nKey.NAV$APPS,
    icon: <Blocks width={16} height={16} aria-hidden="true" />,
    end: true,
  },
];

export function ExtensionsNavigation() {
  const { t } = useTranslation("openhands");

  return (
    <aside
      data-testid="extensions-navbar-desktop"
      className="hidden lg:flex lg:w-65 lg:shrink-0 lg:flex-col lg:gap-2 lg:sticky lg:top-8 lg:self-start"
    >
      <span className="px-2 text-sm font-normal text-contrast">
        {t(I18nKey.NAV$CUSTOMIZE)}
      </span>
      <ExtensionsNavigationLinks />
      <div className="px-2 pt-3">
        <BackendSyncedSettingsBadge />
      </div>
    </aside>
  );
}

function ExtensionsNavigationLinks() {
  const { t } = useTranslation("openhands");
  const { active } = useActiveBackendContext();
  const { backend } = active;
  const isCloudBackend = !isNoBackend(backend) && backend.kind === "cloud";
  const { url: cloudMcpSettingsUrl } = useCloudMcpSettingsUrl();
  return (
    <div className="flex flex-col gap-0.5 pt-0.5">
      {EXTENSIONS_NAV_ITEMS.filter(
        (item) =>
          !(CLOUD_HIDDEN_EXTENSION_PATHS.has(item.to) && isCloudBackend),
      ).map((item) => {
        const isCloudSkillsLink =
          item.to === CLOUD_LINKED_EXTENSION_PATH && isCloudBackend;
        let externalUrl: string | null = null;
        if (isCloudSkillsLink) {
          externalUrl = `${backend.host.replace(/\/+$/, "")}/settings/skills`;
        } else if (item.to === "/mcp") {
          externalUrl = cloudMcpSettingsUrl;
        }
        const baseRow = (
          <span className="shrink-0 flex items-center justify-center">
            {item.icon}
          </span>
        );
        const label = (
          <span className="truncate">
            {isCloudSkillsLink
              ? t(I18nKey.SIDEBAR$SKILLS_AND_PLUGINS_CLOUD_LINK)
              : localizedExtensionLabel(t, item)}
          </span>
        );
        const comingSoonBadge = item.comingSoon && (
          <span className="ms-auto shrink-0 rounded-full border border-contrast/20 bg-contrast/5 px-1.5 py-0.5 text-3xs font-medium text-text-dim">
            {t(I18nKey.NAV$COMING_SOON)}
          </span>
        );

        if (externalUrl) {
          return (
            <a
              key={item.to}
              data-testid={`sidebar-extensions-${item.to}`}
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                sidebarNavRowClassName(),
                "truncate",
                SIDEBAR_ROW_INTERACTIVE_CLASS.idle,
              )}
            >
              {baseRow}
              {label}
              <ExternalLink
                className="ms-auto size-4 shrink-0 text-muted"
                aria-hidden
              />
            </a>
          );
        }

        return (
          <NavigationLink
            key={item.to}
            to={item.to}
            end={item.end}
            data-testid={`sidebar-extensions-${item.to}`}
            className={({ isActive }) =>
              cn(
                sidebarNavRowClassName(),
                "truncate",
                isActive
                  ? SIDEBAR_ROW_INTERACTIVE_CLASS.active
                  : SIDEBAR_ROW_INTERACTIVE_CLASS.idle,
              )
            }
          >
            {baseRow}
            {label}
            {comingSoonBadge}
          </NavigationLink>
        );
      })}
    </div>
  );
}

export function ExtensionsCompactNavigation() {
  const { t } = useTranslation("openhands");
  const { currentPath } = useNavigation();
  const currentItem = EXTENSIONS_NAV_ITEMS.find(
    (item) => currentPath === item.to || currentPath.startsWith(`${item.to}/`),
  );

  return (
    <CompactSectionNavigation
      label={t(I18nKey.NAV$CUSTOMIZE)}
      currentLabel={
        currentItem ? localizedExtensionLabel(t, currentItem) : undefined
      }
      testId="extensions-compact-navigation"
    >
      <ExtensionsNavigationLinks />
    </CompactSectionNavigation>
  );
}
