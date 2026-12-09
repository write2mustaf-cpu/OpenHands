import React from "react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PluginCard } from "./plugin-card";
import { PluginsToolbar } from "./plugins-toolbar";
import { PluginDetailModal } from "./plugin-detail-modal";
import { AddPluginModal } from "./add-plugin-modal";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ConfirmationModal } from "#/components/shared/modals/confirmation-modal";
import {
  buildPluginsViewModel,
  matchesPluginSearch,
  matchesPluginStatus,
  type PluginStatusFilter,
  type PluginViewModel,
} from "./build-plugins-view-model";
import { usePluginsMarketplace } from "#/hooks/query/use-plugins-marketplace";
import { usePlugins } from "#/hooks/query/use-plugins";
import { useLocalPlugins } from "#/hooks/query/use-local-plugins";
import { useInstallPlugin } from "#/hooks/mutation/use-install-plugin";
import { useSetPluginEnabled } from "#/hooks/mutation/use-set-plugin-enabled";
import { useUninstallPlugin } from "#/hooks/mutation/use-uninstall-plugin";
import { useRefreshPlugin } from "#/hooks/mutation/use-refresh-plugin";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { isNoBackend } from "#/api/backend-registry/active-store";
import { useNavigation } from "#/context/navigation-context";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { buildPluginLaunchPath } from "#/utils/plugin-launch-url";
import {
  extensionModuleCardGridClassName,
  extensionModuleCardGridContainerClassName,
  extensionModuleEmptyStateClassName,
} from "#/utils/extension-module-card-classes";

interface PluginsPanelProps {
  embedded?: boolean;
}

export function PluginsPanel({ embedded = false }: PluginsPanelProps) {
  const { t } = useTranslation("openhands");
  const { backend } = useActiveBackend();
  const { navigate } = useNavigation();
  const isLocal = backend.kind === "local" && !isNoBackend(backend);

  const {
    data: marketplace,
    isLoading: marketplaceLoading,
    isError: marketplaceError,
  } = usePluginsMarketplace();
  const {
    data: installed,
    isLoading: installedLoading,
    isError: installedError,
  } = usePlugins();
  const {
    data: local,
    isLoading: localLoading,
    isError: localError,
  } = useLocalPlugins();

  const installPlugin = useInstallPlugin();
  const setPluginEnabled = useSetPluginEnabled();
  const uninstallPlugin = useUninstallPlugin();
  const refreshPlugin = useRefreshPlugin();

  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] =
    React.useState<PluginStatusFilter>("all");
  const [selectedName, setSelectedName] = React.useState<string | null>(null);
  const [showAddModal, setShowAddModal] = React.useState(false);
  const [uninstallTarget, setUninstallTarget] =
    React.useState<PluginViewModel | null>(null);

  const plugins = React.useMemo(
    () => buildPluginsViewModel(marketplace, installed, local),
    [marketplace, installed, local],
  );

  const filteredPlugins = React.useMemo(
    () =>
      plugins.filter(
        (plugin) =>
          matchesPluginStatus(plugin, statusFilter) &&
          matchesPluginSearch(plugin, searchQuery),
      ),
    [plugins, statusFilter, searchQuery],
  );

  const selectedPlugin = selectedName
    ? (plugins.find((plugin) => plugin.name === selectedName) ?? null)
    : null;

  const isLoading = marketplaceLoading || installedLoading || localLoading;

  const pendingName =
    (setPluginEnabled.isPending
      ? setPluginEnabled.variables?.name
      : undefined) ??
    (uninstallPlugin.isPending ? uninstallPlugin.variables : undefined) ??
    (refreshPlugin.isPending ? refreshPlugin.variables : undefined) ??
    null;

  const isPluginBusy = (plugin: PluginViewModel): boolean =>
    pendingName === plugin.name ||
    (installPlugin.isPending &&
      (installPlugin.variables?.source === plugin.source ||
        (!plugin.installed && !plugin.isLocal)));

  const handleInstall = (plugin: PluginViewModel) => {
    if (!plugin.source || isPluginBusy(plugin)) return;
    installPlugin.mutate({
      source: plugin.source,
      ref: plugin.ref,
      repo_path: plugin.repoPath,
    });
  };

  const handleToggle = (plugin: PluginViewModel, enabled: boolean) => {
    if (isPluginBusy(plugin) || setPluginEnabled.isPending) return;
    setPluginEnabled.mutate({ name: plugin.name, enabled });
  };

  const confirmUninstall = () => {
    if (!uninstallTarget || uninstallPlugin.isPending) return;
    const name = uninstallTarget.name;
    uninstallPlugin.mutate(name, {
      onSuccess: () => {
        setUninstallTarget(null);
        setSelectedName((current) => (current === name ? null : current));
      },
    });
  };

  const handleRefresh = (plugin: PluginViewModel) => {
    if (isPluginBusy(plugin) || refreshPlugin.isPending) return;
    refreshPlugin.mutate(plugin.name);
  };

  const handleStartConversation = (plugin: PluginViewModel) => {
    if (!plugin.source || isPluginBusy(plugin)) return;
    navigate(
      buildPluginLaunchPath([
        { source: plugin.source, ref: plugin.ref, repo_path: plugin.repoPath },
      ]),
    );
  };

  return (
    <div
      data-testid={embedded ? "plugins-panel-embedded" : "plugins-panel"}
      className="flex min-w-0 flex-col gap-6"
    >
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl font-semibold leading-6 text-foreground">
            {t(I18nKey.SETTINGS$PLUGINS_TITLE)}
          </h2>
          <div
            data-testid="plugins-settings-description"
            className="max-w-2xl text-sm text-tertiary-light"
          >
            {t(I18nKey.SETTINGS$PLUGINS_PAGE_DESCRIPTION)}
          </div>
        </div>
        <BrandButton
          type="button"
          variant="secondary"
          testId="plugins-add-plugin-button"
          isDisabled={!isLocal || installPlugin.isPending}
          className="flex-shrink-0 whitespace-nowrap"
          onClick={() => setShowAddModal(true)}
        >
          {t(I18nKey.SETTINGS$PLUGINS_ADD_BUTTON)}
        </BrandButton>
      </div>

      {marketplaceError || installedError || localError ? (
        <div
          data-testid="plugins-error"
          className="flex items-start gap-2 rounded-xl border border-feedback-error/30 bg-feedback-error/5 p-3 text-xs text-feedback-error"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t(I18nKey.COMMON$FETCH_ERROR)}
        </div>
      ) : null}

      {isLoading && (
        <div className="flex flex-col gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-tertiary animate-pulse"
            />
          ))}
        </div>
      )}

      {!isLoading && plugins.length === 0 && (
        <div
          data-testid="plugins-empty"
          className={extensionModuleEmptyStateClassName}
        >
          <p className="text-sm text-tertiary-light">
            {t(I18nKey.SETTINGS$PLUGINS_NO_PLUGINS)}
          </p>
        </div>
      )}

      {!isLoading && plugins.length > 0 && (
        <>
          <PluginsToolbar
            search={searchQuery}
            onSearchChange={setSearchQuery}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
          />
          {filteredPlugins.length === 0 ? (
            <div
              data-testid="plugins-no-match"
              className={extensionModuleEmptyStateClassName}
            >
              <p className="text-sm text-tertiary-light">
                {t(I18nKey.SETTINGS$PLUGINS_NO_MATCH)}
              </p>
            </div>
          ) : (
            <section
              className={cn(
                "flex min-w-0 flex-col gap-3",
                extensionModuleCardGridContainerClassName,
              )}
            >
              <div className={extensionModuleCardGridClassName}>
                {filteredPlugins.map((plugin) => (
                  <PluginCard
                    key={plugin.name}
                    plugin={plugin}
                    isBusy={isPluginBusy(plugin)}
                    isDisabled={!isLocal}
                    onOpen={() => setSelectedName(plugin.name)}
                    onInstall={() => handleInstall(plugin)}
                    onToggle={(enabled) => handleToggle(plugin, enabled)}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {selectedPlugin && (
        <PluginDetailModal
          plugin={selectedPlugin}
          isBusy={isPluginBusy(selectedPlugin)}
          isDisabled={!isLocal}
          onToggle={(enabled) => handleToggle(selectedPlugin, enabled)}
          onInstall={() => handleInstall(selectedPlugin)}
          onUninstall={() => setUninstallTarget(selectedPlugin)}
          onRefresh={() => handleRefresh(selectedPlugin)}
          onStartConversation={() => handleStartConversation(selectedPlugin)}
          onClose={() => setSelectedName(null)}
        />
      )}

      {showAddModal && (
        <AddPluginModal onClose={() => setShowAddModal(false)} />
      )}

      {uninstallTarget && (
        <ConfirmationModal
          text={t(I18nKey.SETTINGS$PLUGINS_UNINSTALL)}
          confirmText={t(I18nKey.SETTINGS$PLUGINS_UNINSTALL)}
          isConfirming={uninstallPlugin.isPending}
          onConfirm={confirmUninstall}
          onCancel={() => setUninstallTarget(null)}
        >
          <p className="text-sm font-medium text-contrast">
            {uninstallTarget.name}
          </p>
        </ConfirmationModal>
      )}
    </div>
  );
}
