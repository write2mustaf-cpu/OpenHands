import { useConfig } from "#/hooks/query/use-config";
import {
  LOCKED_CLOUD_SETTINGS_NAV_PATH,
  OSS_NAV_ITEMS,
  SettingsNavItem,
} from "#/constants/settings-nav";
import { isSettingsPageHidden } from "#/utils/settings-utils";
import { I18nKey } from "#/i18n/declaration";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { getLockedCloudHost } from "#/api/agent-server-config";
import { isNativePlatform } from "#/lib/native-platform";

export type SettingsNavRenderedItem =
  | {
      type: "item";
      item: SettingsNavItem;
    }
  | { type: "header"; text: I18nKey }
  | { type: "divider" };

// Locally each agent profile owns these settings.
const PROFILE_OWNED_SETTINGS_PATHS = new Set(["/settings/condenser"]);
// Experimental features live on a local agent server; Cloud has none yet.
const LOCAL_ONLY_SETTINGS_PATHS = new Set([
  "/settings/experimental",
  "/settings/telegram",
]);

export function useSettingsNavItems(): SettingsNavRenderedItem[] {
  const { data: config } = useConfig();
  const { backend } = useActiveBackend();
  const featureFlags = config?.feature_flags;
  // Locked-to-Cloud (SaaS / self-hosted OHE) lists only the Application page;
  // the OHE settings shell behind "All Cloud Settings" owns the rest (OHE-3168).
  const isLockedToCloud = getLockedCloudHost() !== null;
  // The in-app Telegram receiver works on Android with either backend, so the
  // page must stay reachable there even when the backend is Cloud.
  const nativeTelegram = isNativePlatform();

  return OSS_NAV_ITEMS.filter(
    (item) =>
      !isSettingsPageHidden(item.to, featureFlags) &&
      (!isLockedToCloud || item.to === LOCKED_CLOUD_SETTINGS_NAV_PATH) &&
      (backend.kind === "cloud" ||
        !PROFILE_OWNED_SETTINGS_PATHS.has(item.to)) &&
      (backend.kind === "local" ||
        !LOCAL_ONLY_SETTINGS_PATHS.has(item.to) ||
        (nativeTelegram && item.to === "/settings/telegram")),
  ).map((item) => {
    const renamedItem =
      item.to === "/settings"
        ? {
            ...item,
            text:
              backend.kind === "local"
                ? I18nKey.SETTINGS$LLM_PROFILES
                : item.text,
            subtitle:
              backend.kind === "local"
                ? I18nKey.SETTINGS$PAGE_LLM_PROFILES_SUBLINE
                : item.subtitle,
          }
        : item;

    return { type: "item", item: renamedItem };
  });
}
