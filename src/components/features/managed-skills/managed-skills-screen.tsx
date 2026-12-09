import React from "react";
import {
  AlertTriangle,
  Download,
  FileJson,
  Plus,
  Puzzle,
  RefreshCw,
  Sparkles,
  Upload,
  WifiOff,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ManagedSkill } from "#/types/managed-skill";
import type { ManagedSkillView } from "#/hooks/use-managed-skills";
import { useManagedSkills } from "#/hooks/use-managed-skills";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { isNoBackend } from "#/api/backend-registry/active-store";
import { I18nKey } from "#/i18n/declaration";
import {
  ExtensionsCompactNavigation,
  ExtensionsNavigation,
} from "#/components/features/skills/extensions-navigation";
import { PluginsPanel } from "#/components/features/plugins/plugins-panel";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ConfirmationModal } from "#/components/shared/modals/confirmation-modal";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import {
  displayErrorToast,
  displaySuccessToast,
  displayWarningToast,
} from "#/utils/custom-toast-handlers";
import {
  compareSkillVersions,
  parseSkillDocument,
  serializeSkillDocument,
  slugifySkillName,
  validateManagedSkillInput,
} from "#/utils/managed-skills";
import {
  fetchSkillMarkdown,
  parseGithubSkillSource,
} from "#/utils/github-skill-source";
import { matchesSearchText } from "#/utils/search-normalization";
import {
  statusToneBadgeClassName,
  statusToneBannerClassName,
} from "#/utils/status-tone-classes";
import { settingsLikeMainScrollClassName } from "#/utils/settings-like-page-layout-classes";
import { cn } from "#/utils/utils";
import { ManagedSkillCard } from "./managed-skill-card";
import { ManagedSkillDetailModal } from "./managed-skill-detail-modal";
import { ManagedSkillEditorModal } from "./managed-skill-editor-modal";
import { ManagedSkillInstallModal } from "./managed-skill-install-modal";
import { ManagedSkillsImportModal } from "./managed-skills-import-modal";
import { AutoSkillModal } from "./auto-skill-modal";
import { AutoSkillsPanel } from "./auto-skills-panel";
import {
  ManagedSkillsToolbar,
  type ManagedSkillFilter,
  type ManagedSkillSort,
} from "./managed-skills-toolbar";
import {
  downloadTextFile,
  formatSkillDate,
  safeSkillFilename,
} from "./managed-skill-ui";

type DeleteTarget =
  | { kind: "single"; skill: ManagedSkillView }
  | { kind: "bulk"; skills: ManagedSkillView[] };

interface ManagedSkillsScreenProps {
  initialTab?: "skills" | "plugins";
}

export function ManagedSkillsScreen({
  initialTab = "skills",
}: ManagedSkillsScreenProps) {
  const { t, i18n } = useTranslation("openhands");
  const { backend } = useActiveBackend();
  const canManagePlugins = backend.kind === "local" && !isNoBackend(backend);
  const controller = useManagedSkills();
  const updateSkill = useManagedSkillsStore((state) => state.updateSkill);
  const setUpdateAvailable = useManagedSkillsStore(
    (state) => state.setUpdateAvailable,
  );
  const clearConflict = useManagedSkillsStore((state) => state.clearConflict);
  const exportBackup = useManagedSkillsStore((state) => state.exportBackup);
  const managedSkills = useManagedSkillsStore((state) => state.skills);

  const [tab, setTab] = React.useState<"skills" | "plugins">(
    canManagePlugins ? initialTab : "skills",
  );
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<ManagedSkillFilter>("all");
  const [sort, setSort] = React.useState<ManagedSkillSort>("recent");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [editorTarget, setEditorTarget] = React.useState<string | "new" | null>(
    null,
  );
  const [installOpen, setInstallOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [autoSkillOpen, setAutoSkillOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<DeleteTarget | null>(
    null,
  );
  const [syncing, setSyncing] = React.useState(false);
  const [checkingUpdates, setCheckingUpdates] = React.useState(false);
  const [pendingSkillIds, setPendingSkillIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const pendingSkillIdsRef = React.useRef<Set<string>>(new Set());
  const [deleting, setDeleting] = React.useState(false);
  const [pullDistance, setPullDistance] = React.useState(0);
  const scrollRef = React.useRef<HTMLElement>(null);
  const touchStartRef = React.useRef<number | null>(null);
  const deletingRef = React.useRef(false);
  const syncingRef = React.useRef(false);
  const checkingUpdatesRef = React.useRef(false);

  const filteredSkills = React.useMemo(() => {
    const byFilter = controller.skills.filter((skill) => {
      if (filter === "enabled") return skill.enabled;
      if (filter === "disabled") return !skill.enabled;
      if (filter === "installed") {
        return (
          skill.origin === "native" ||
          skill.kind === "installed" ||
          skill.source === "github" ||
          skill.source === "file" ||
          skill.source === "text"
        );
      }
      if (filter === "suggested") return skill.suggested;
      if (filter === "auto") return skill.autoGenerated;
      return true;
    });
    const byQuery = byFilter.filter((skill) =>
      matchesSearchText(
        [
          skill.name,
          skill.description,
          skill.slug,
          skill.sourceLabel ?? "",
          ...(skill.triggers ?? []),
        ],
        query,
      ),
    );
    return [...byQuery].sort((left, right) => {
      if (sort === "usage") return right.usageCount - left.usageCount;
      if (sort === "name") {
        return left.name.localeCompare(right.name, i18n.language);
      }
      return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
    });
  }, [controller.skills, filter, i18n.language, query, sort]);

  React.useEffect(() => {
    setSelectedIds((current) => {
      const available = new Set(controller.skills.map((skill) => skill.id));
      const next = new Set([...current].filter((id) => available.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [controller.skills]);

  React.useEffect(() => {
    setSelectedIds(new Set());
  }, [filter, query]);

  React.useEffect(() => {
    if (
      editorTarget &&
      editorTarget !== "new" &&
      !controller.skills.some((skill) => skill.id === editorTarget)
    ) {
      setEditorTarget(null);
    }
  }, [controller.skills, editorTarget]);

  React.useEffect(() => {
    if (detailId && !controller.skills.some((skill) => skill.id === detailId)) {
      setDetailId(null);
    }
  }, [controller.skills, detailId]);

  const detailSkill = detailId
    ? (controller.skills.find((skill) => skill.id === detailId) ?? null)
    : null;
  const editorSkill =
    editorTarget && editorTarget !== "new"
      ? (controller.skills.find((skill) => skill.id === editorTarget) ?? null)
      : null;
  const selectedSkills = controller.skills.filter((skill) =>
    selectedIds.has(skill.id),
  );
  const allSelected =
    filteredSkills.length > 0 &&
    filteredSkills.every((skill) => selectedIds.has(skill.id));
  const conflictCount = controller.skills.filter(
    (skill) => skill.conflict,
  ).length;

  const handleSync = React.useCallback(async () => {
    if (syncingRef.current || controller.isBusy) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      await controller.syncNow();
      displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_SYNCED));
    } catch {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [controller, t]);

  const markPending = (ids: string[], pending: boolean) => {
    const next = new Set(pendingSkillIdsRef.current);
    for (const id of ids) {
      if (pending) next.add(id);
      else next.delete(id);
    }
    pendingSkillIdsRef.current = next;
    setPendingSkillIds(next);
  };

  const handleToggle = async (skill: ManagedSkillView, enabled: boolean) => {
    if (pendingSkillIdsRef.current.has(skill.id)) return;
    if ((skill.origin === "native" || skill.nativeName) && controller.isBusy) {
      return;
    }
    markPending([skill.id], true);
    try {
      await controller.toggle(skill, enabled);
    } catch {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
    } finally {
      markPending([skill.id], false);
    }
  };

  const handleRefresh = async (skill: ManagedSkillView) => {
    if (pendingSkillIdsRef.current.has(skill.id) || controller.isBusy) return;
    markPending([skill.id], true);
    try {
      await controller.refresh(skill);
    } catch {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
    } finally {
      markPending([skill.id], false);
    }
  };

  const handleBulkToggle = async (enabled: boolean) => {
    if (
      selectedSkills.some((skill) =>
        pendingSkillIdsRef.current.has(skill.id),
      ) ||
      (controller.isBusy &&
        selectedSkills.some(
          (skill) => skill.origin === "native" || skill.nativeName,
        ))
    ) {
      return;
    }
    const ids = selectedSkills.map((skill) => skill.id);
    markPending(ids, true);
    try {
      const results = await Promise.allSettled(
        selectedSkills.map((skill) => controller.toggle(skill, enabled)),
      );
      if (results.some((result) => result.status === "rejected")) {
        displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
      }
    } finally {
      markPending(ids, false);
    }
  };

  const handleDelete = (skill: ManagedSkillView) => {
    if (
      !skill.canDelete ||
      pendingSkillIdsRef.current.has(skill.id) ||
      ((skill.origin === "native" || skill.nativeName) && controller.isBusy)
    ) {
      return;
    }
    setDeleteTarget({ kind: "single", skill });
  };

  const handleBulkDelete = () => {
    const deletable = selectedSkills.filter(
      (skill) => skill.canDelete && !pendingSkillIdsRef.current.has(skill.id),
    );
    if (deletable.length === 0) return;
    setDeleteTarget({ kind: "bulk", skills: deletable });
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deletingRef.current) return;
    const targets =
      deleteTarget.kind === "single"
        ? [deleteTarget.skill]
        : deleteTarget.skills;
    if (
      targets.some((skill) => pendingSkillIdsRef.current.has(skill.id)) ||
      (controller.isBusy &&
        targets.some((skill) => skill.origin === "native" || skill.nativeName))
    ) {
      return;
    }
    deletingRef.current = true;
    setDeleting(true);
    try {
      const results = await Promise.allSettled(
        targets.map((skill) => controller.remove(skill)),
      );
      setDeleteTarget(null);
      setSelectedIds(new Set());
      setDetailId(null);
      if (results.some((result) => result.status === "rejected")) {
        displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
      } else {
        displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_DELETED));
      }
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleDuplicate = (skill: ManagedSkillView) => {
    const id = controller.duplicate(skill);
    if (!id) {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
      return;
    }
    displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_DUPLICATED));
    setDetailId(id);
  };

  const handleExportOne = (skill: ManagedSkill) => {
    downloadTextFile(safeSkillFilename(skill), serializeSkillDocument(skill));
    displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_EXPORT_DONE));
  };

  const handleExportAll = () => {
    downloadTextFile(
      "openhands-managed-skills.json",
      JSON.stringify(exportBackup(), null, 2),
      "application/json;charset=utf-8",
    );
    displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_EXPORT_DONE));
  };

  const handleShare = async (skill: ManagedSkill) => {
    const text = serializeSkillDocument(skill);
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        try {
          await navigator.share({ title: skill.name, text });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
        }
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          displaySuccessToast(t(I18nKey.BUTTON$COPIED));
          return;
        } catch {
          // Clipboard permission can be denied on insecure origins.
        }
      }
      downloadTextFile(safeSkillFilename(skill), text);
      displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_EXPORT_DONE));
    } catch {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_SHARE_ERROR));
    }
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdatesRef.current) return;
    const candidates = managedSkills.filter(
      (skill) =>
        skill.sourceUrl && (skill.source === "github" || skill.nativeName),
    );
    if (candidates.length === 0) {
      displaySuccessToast(t(I18nKey.COMMON$NO_RESULTS));
      return;
    }
    checkingUpdatesRef.current = true;
    setCheckingUpdates(true);
    let updates = 0;
    await Promise.allSettled(
      candidates.map(async (skill) => {
        if (!skill.sourceUrl) return;
        const source = parseGithubSkillSource(skill.sourceUrl);
        if (!source) return;
        try {
          const content = await fetchSkillMarkdown(source.rawUrl);
          const parsed = parseSkillDocument(content, skill.name);
          if (
            parsed.version &&
            compareSkillVersions(parsed.version, skill.version) > 0
          ) {
            setUpdateAvailable(skill.id, parsed.version);
            updates += 1;
          } else {
            setUpdateAvailable(skill.id, null);
          }
        } catch {
          /* a single unreachable source must not fail the whole check */
        }
      }),
    );
    checkingUpdatesRef.current = false;
    setCheckingUpdates(false);
    displaySuccessToast(
      updates > 0
        ? t(I18nKey.SETTINGS$SKILLS_MANAGER_UPDATES_FOUND, {
            count: String(updates),
          })
        : t(I18nKey.COMMON$NO_RESULTS),
    );
  };

  const handleApplyUpdate = async (skill: ManagedSkillView) => {
    if (!skill.sourceUrl || controller.isBusy) return;
    try {
      const source = parseGithubSkillSource(skill.sourceUrl);
      if (!source) {
        displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
        return;
      }
      const content = await fetchSkillMarkdown(source.rawUrl);
      const parsed = parseSkillDocument(content, skill.name);
      const validation = validateManagedSkillInput({
        name: parsed.name,
        description: parsed.description,
        version: parsed.version,
        triggers: parsed.triggers,
        instructions: parsed.instructions,
      });
      if (!validation.valid) {
        displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
        return;
      }
      if (skill.origin !== "native") {
        if (
          !updateSkill(skill.id, {
            name: parsed.name,
            description: parsed.description,
            version: parsed.version,
            triggers: parsed.triggers,
            instructions: parsed.instructions,
          })
        ) {
          displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
          return;
        }
      }
      if (skill.origin === "native" || skill.nativeName) {
        await controller.refresh(skill);
      }
      setUpdateAvailable(skill.id, null);
      displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_UPDATED_DONE));
    } catch {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
    }
  };

  const handleResolveConflict = (
    skill: ManagedSkillView,
    choice: "local" | "cloud",
  ) => {
    if (choice === "local") {
      clearConflict(
        skill.id,
        skill.conflict?.remoteUpdatedAt ?? new Date().toISOString(),
      );
      displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_CONFLICT_RESOLVED));
      return;
    }
    const remote = controller.cloudSkills.find(
      (entry) =>
        slugifySkillName(entry.slug || entry.name) ===
        slugifySkillName(skill.slug || skill.name),
    );
    if (!remote) {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
      return;
    }
    if (
      !updateSkill(skill.id, {
        name: remote.name,
        description: remote.description,
        version: remote.version,
        triggers: remote.triggers,
        instructions: remote.instructions || skill.instructions,
        sourceUrl: remote.sourceUrl,
      })
    ) {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
      return;
    }
    clearConflict(skill.id);
    displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_CONFLICT_RESOLVED));
  };

  const handleTouchStart = (event: React.TouchEvent) => {
    touchStartRef.current =
      tab === "skills" && (scrollRef.current?.scrollTop ?? 0) <= 0
        ? (event.touches[0]?.clientY ?? null)
        : null;
  };

  const handleTouchMove = (event: React.TouchEvent) => {
    if (touchStartRef.current === null) return;
    const delta = (event.touches[0]?.clientY ?? 0) - touchStartRef.current;
    setPullDistance(delta > 0 ? Math.min(84, delta * 0.55) : 0);
  };

  const handleTouchEnd = async () => {
    touchStartRef.current = null;
    const shouldRefresh = tab === "skills" && pullDistance >= 52;
    setPullDistance(0);
    if (shouldRefresh) await handleSync();
  };

  const tabs = [
    {
      id: "skills" as const,
      label: t(I18nKey.SETTINGS$SKILLS_TITLE),
      icon: <Sparkles className="size-4" aria-hidden />,
      count: controller.skills.length,
    },
    ...(canManagePlugins
      ? [
          {
            id: "plugins" as const,
            label: t(I18nKey.SETTINGS$PLUGINS_TITLE),
            icon: <Puzzle className="size-4" aria-hidden />,
            count: null,
          },
        ]
      : []),
  ];

  React.useEffect(() => {
    if (!canManagePlugins && tab === "plugins") setTab("skills");
  }, [canManagePlugins, tab]);

  return (
    <div
      data-testid="skills-manager-screen"
      className="flex h-full gap-4 lg:gap-10 lg:ps-10"
    >
      <ExtensionsNavigation />
      <main
        ref={scrollRef}
        className={cn(settingsLikeMainScrollClassName, "relative h-full")}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          touchStartRef.current = null;
          setPullDistance(0);
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none sticky top-0 z-10 flex pull-refresh-indicator items-center justify-center overflow-hidden text-tertiary-alt transition-all"
          style={
            {
              "--pull-height": `${pullDistance}px`,
              "--pull-opacity": pullDistance > 0 ? "1" : "0",
            } as React.CSSProperties
          }
        >
          <RefreshCw
            className={cn("size-4", pullDistance >= 52 && "animate-spin")}
            aria-hidden
          />
          <span className="ms-1.5 text-2xs">{t(I18nKey.BUTTON$REFRESH)}</span>
        </div>

        <div className="mx-auto flex w-full min-w-0 max-w-275 flex-col gap-5">
          <ExtensionsCompactNavigation />

          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <h1 className="text-xl font-semibold leading-6 text-foreground">
                {t(I18nKey.SIDEBAR$SKILLS_AND_PLUGINS_CLOUD_LINK)}
              </h1>
              <p className="max-w-2xl text-sm leading-5 text-tertiary-light">
                {t(I18nKey.SETTINGS$SKILLS_MANAGER_DESCRIPTION)}
              </p>
            </div>
            {tab === "skills" ? (
              <div className="flex flex-wrap items-center gap-2">
                <BrandButton
                  type="button"
                  variant="primary"
                  testId="managed-skills-new"
                  startContent={<Plus className="size-4" aria-hidden />}
                  onClick={() => setEditorTarget("new")}
                >
                  {t(I18nKey.SETTINGS$SKILLS_ADD_BUTTON)}
                </BrandButton>
                <BrandButton
                  type="button"
                  variant="secondary"
                  testId="managed-skills-install"
                  startContent={<Download className="size-4" aria-hidden />}
                  onClick={() => setInstallOpen(true)}
                >
                  {t(I18nKey.SETTINGS$PLUGINS_INSTALL)}
                </BrandButton>
              </div>
            ) : null}
          </div>

          {tab === "skills" ? (
            <AutoSkillsPanel onBuild={() => setAutoSkillOpen(true)} />
          ) : null}

          {tab === "skills" ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-border bg-base-secondary px-3 py-2">
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing || controller.isBusy}
                className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-tertiary-light hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw
                  className={cn("size-3.5", syncing && "animate-spin")}
                  aria-hidden
                />
                {t(I18nKey.BUTTON$REFRESH)}
              </button>
              <span className="h-4 w-px bg-border" aria-hidden />
              <span className="text-2xs text-tertiary-alt">
                {t(I18nKey.SETTINGS$SKILLS_MANAGER_LAST_SYNC, {
                  date: controller.lastSyncedAt
                    ? formatSkillDate(controller.lastSyncedAt, i18n.language)
                    : t(I18nKey.SETTINGS$SKILLS_MANAGER_NEVER),
                })}
              </span>
              <span
                className={cn(
                  "ms-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs",
                  controller.isOnline
                    ? statusToneBadgeClassName.success
                    : "bg-markdown-alert-warning/10 text-markdown-alert-warning dark:text-markdown-alert-warning",
                )}
              >
                {controller.isOnline ? null : (
                  <WifiOff className="size-3" aria-hidden />
                )}
                {t(
                  controller.isOnline
                    ? I18nKey.SETTINGS$SKILLS_MANAGER_ONLINE
                    : I18nKey.SETTINGS$SKILLS_MANAGER_OFFLINE,
                )}
              </span>
              <button
                type="button"
                onClick={handleCheckUpdates}
                disabled={checkingUpdates}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-tertiary-light hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw
                  className={cn("size-3.5", checkingUpdates && "animate-spin")}
                  aria-hidden
                />
                {t(I18nKey.SETTINGS$PLUGINS_REFRESH)}
              </button>
            </div>
          ) : null}

          {!controller.isOnline ? (
            <div className="flex items-start gap-2 rounded-xl border border-markdown-alert-warning/30 bg-markdown-alert-warning/5 p-3 text-xs text-markdown-alert-warning dark:text-markdown-alert-warning">
              <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_OFFLINE_BODY)}
            </div>
          ) : null}

          {tab === "skills" && controller.isError ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-feedback-error/30 bg-feedback-error/5 p-3 text-xs text-feedback-error">
              <span className="flex items-center gap-2">
                <AlertTriangle className="size-4" aria-hidden />
                {t(I18nKey.COMMON$FETCH_ERROR)}
              </span>
              <BrandButton
                type="button"
                variant="secondary"
                onClick={handleSync}
              >
                {t(I18nKey.BUTTON$REFRESH)}
              </BrandButton>
            </div>
          ) : null}

          {tab === "skills" && conflictCount > 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-feedback-error/30 bg-feedback-error/5 p-3 text-xs text-feedback-error">
              <AlertTriangle className="size-4" aria-hidden />
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_CONFLICT_BANNER, {
                count: String(conflictCount),
              })}
            </div>
          ) : null}

          {tab === "skills" ? (
            <div
              className={cn(
                "rounded-xl p-3 text-xs leading-5",
                statusToneBannerClassName.info,
              )}
            >
              {t(
                controller.isOnline
                  ? I18nKey.SETTINGS$SKILLS_MANAGER_CLOUD_NOTICE
                  : I18nKey.SETTINGS$SKILLS_MANAGER_LOCAL_NOTICE,
              )}
            </div>
          ) : null}

          <div className="flex min-w-0 items-center gap-1 rounded-xl bg-base-secondary p-1">
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setTab(entry.id)}
                aria-pressed={tab === entry.id}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm transition-colors",
                  tab === entry.id
                    ? "bg-surface-raised text-foreground shadow-sm"
                    : "text-tertiary-light hover:text-foreground",
                )}
              >
                {entry.icon}
                {entry.label}
                {entry.count !== null ? (
                  <span className="rounded-full bg-border px-1.5 text-2xs">
                    {entry.count}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          {tab === "plugins" ? (
            <PluginsPanel embedded />
          ) : (
            <>
              <ManagedSkillsToolbar
                query={query}
                onQueryChange={setQuery}
                filter={filter}
                onFilterChange={setFilter}
                sort={sort}
                onSortChange={setSort}
                selectedCount={selectedSkills.length}
                canBulkDelete={selectedSkills.some((skill) => skill.canDelete)}
                canBulkToggle={selectedSkills.some((skill) => skill.canToggle)}
                canSelectAll={filteredSkills.length > 0}
                allSelected={allSelected}
                onToggleSelectAll={() => {
                  if (allSelected) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(
                      new Set(filteredSkills.map((skill) => skill.id)),
                    );
                  }
                }}
                onBulkEnable={() => handleBulkToggle(true)}
                onBulkDisable={() => handleBulkToggle(false)}
                onBulkDelete={handleBulkDelete}
                onClearSelection={() => setSelectedIds(new Set())}
              />

              <div className="flex flex-wrap items-center gap-2">
                <BrandButton
                  type="button"
                  variant="tertiary"
                  startContent={<Upload className="size-4" aria-hidden />}
                  onClick={() => setImportOpen(true)}
                >
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT)}
                </BrandButton>
                <BrandButton
                  type="button"
                  variant="tertiary"
                  startContent={<FileJson className="size-4" aria-hidden />}
                  onClick={handleExportAll}
                >
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_EXPORT)}
                </BrandButton>
              </div>

              {controller.isLoading ? (
                <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                  {[1, 2, 3, 4, 5, 6].map((index) => (
                    <div
                      key={index}
                      className="h-44 animate-pulse rounded-2xl bg-tertiary"
                    />
                  ))}
                </div>
              ) : filteredSkills.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-border p-8 text-center">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-surface-raised text-tertiary-alt">
                    <Sparkles className="size-6" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {query || filter !== "all"
                        ? t(I18nKey.SETTINGS$SKILLS_NO_MATCH)
                        : t(I18nKey.SETTINGS$SKILLS_NO_SKILLS)}
                    </h3>
                    <p className="mt-1 max-w-md text-xs leading-5 text-tertiary-light">
                      {t(I18nKey.SETTINGS$SKILLS_MANAGER_EMPTY_BODY)}
                    </p>
                  </div>
                  {!query && filter === "all" ? (
                    <div className="flex flex-wrap justify-center gap-2">
                      <BrandButton
                        type="button"
                        variant="primary"
                        startContent={<Plus className="size-4" aria-hidden />}
                        onClick={() => setEditorTarget("new")}
                      >
                        {t(I18nKey.SETTINGS$SKILLS_ADD_BUTTON)}
                      </BrandButton>
                      <BrandButton
                        type="button"
                        variant="secondary"
                        startContent={
                          <Download className="size-4" aria-hidden />
                        }
                        onClick={() => setInstallOpen(true)}
                      >
                        {t(I18nKey.SETTINGS$PLUGINS_INSTALL)}
                      </BrandButton>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                  {filteredSkills.map((skill) => (
                    <ManagedSkillCard
                      key={skill.id}
                      skill={skill}
                      isBusy={
                        pendingSkillIds.has(skill.id) ||
                        ((skill.origin === "native" ||
                          Boolean(skill.nativeName)) &&
                          controller.isBusy)
                      }
                      selected={selectedIds.has(skill.id)}
                      onSelect={(selected) => {
                        setSelectedIds((current) => {
                          const next = new Set(current);
                          if (selected) next.add(skill.id);
                          else next.delete(skill.id);
                          return next;
                        });
                      }}
                      onOpen={() => setDetailId(skill.id)}
                      onToggle={(enabled) => handleToggle(skill, enabled)}
                      onEdit={() => setEditorTarget(skill.id)}
                      onDuplicate={() => handleDuplicate(skill)}
                      onExport={() => handleExportOne(skill)}
                      onShare={() => handleShare(skill)}
                      onDelete={() => handleDelete(skill)}
                      onRefresh={() => handleRefresh(skill)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {detailSkill ? (
        <ManagedSkillDetailModal
          skill={detailSkill}
          onClose={() => setDetailId(null)}
          onEdit={() => {
            setDetailId(null);
            setEditorTarget(detailSkill.id);
          }}
          onDuplicate={() => handleDuplicate(detailSkill)}
          onExport={() => handleExportOne(detailSkill)}
          onShare={() => handleShare(detailSkill)}
          onDelete={() => handleDelete(detailSkill)}
          onToggle={(enabled) => handleToggle(detailSkill, enabled)}
          onRefresh={() => handleRefresh(detailSkill)}
          onApplyUpdate={() => handleApplyUpdate(detailSkill)}
          onResolveConflict={(choice) =>
            handleResolveConflict(detailSkill, choice)
          }
        />
      ) : null}

      {editorTarget ? (
        <ManagedSkillEditorModal
          key={editorTarget}
          skill={editorSkill}
          onClose={() => setEditorTarget(null)}
          onSaved={(id) => {
            setEditorTarget(null);
            setDetailId(id);
          }}
        />
      ) : null}

      {autoSkillOpen ? (
        <AutoSkillModal
          onClose={() => setAutoSkillOpen(false)}
          onCreated={(id, mode) => {
            setAutoSkillOpen(false);
            setDetailId(id);
            displaySuccessToast(
              t(
                mode === "created"
                  ? I18nKey.SETTINGS$SKILLS_AUTO_CREATED
                  : I18nKey.SETTINGS$SKILLS_AUTO_REUSED,
              ),
            );
            void controller.refetch();
          }}
        />
      ) : null}

      {installOpen ? (
        <ManagedSkillInstallModal
          onClose={() => setInstallOpen(false)}
          onInstalled={(id) => {
            setInstallOpen(false);
            setDetailId(id);
            void controller.refetch();
          }}
        />
      ) : null}

      {importOpen ? (
        <ManagedSkillsImportModal
          onClose={() => setImportOpen(false)}
          onImported={(result) => {
            setImportOpen(false);
            const summary = t(I18nKey.SETTINGS$SKILLS_MANAGER_IMPORT_SUMMARY, {
              imported: String(result.imported),
              skipped: String(result.skipped),
            });
            if (result.errors.length > 0) {
              if (result.imported === 0) displayErrorToast(summary);
              else displayWarningToast(summary);
              return;
            }
            displaySuccessToast(summary);
          }}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmationModal
          text={
            deleteTarget.kind === "single"
              ? t(I18nKey.SETTINGS$SKILLS_MANAGER_DELETE_BODY, {
                  name: deleteTarget.skill.name,
                })
              : t(I18nKey.SETTINGS$SKILLS_MANAGER_DELETE_BULK_BODY, {
                  count: String(deleteTarget.skills.length),
                })
          }
          confirmText={t(I18nKey.BUTTON$DELETE)}
          isConfirming={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );
}
