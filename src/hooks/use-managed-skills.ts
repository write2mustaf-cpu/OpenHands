import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ManagedSkill } from "#/types/managed-skill";
import type { SkillInfo } from "#/types/settings";
import { useActiveBackend } from "#/contexts/active-backend-context";
import {
  fetchCatalogManagedSkills,
  fetchCloudManagedSkills,
  isLocalManagedSkillsBackend,
  listNativeInstalledSkillDetails,
  nativeInstalledToManagedSkill,
  refreshNativeSkill,
  setNativeSkillEnabled,
  syncNativeSkills,
  uninstallNativeSkill,
} from "#/api/managed-skills-service";
import {
  isSkillActiveForConversation,
  useManagedSkillsStore,
} from "#/stores/managed-skills-store";
import { useSkillEnablement } from "#/hooks/use-skill-enablement";
import {
  compareSkillVersions,
  copySkillName,
  slugifySkillName,
} from "#/utils/managed-skills";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";

export type ManagedSkillOrigin = "managed" | "native" | "catalog" | "cloud";

export interface ManagedSkillView extends ManagedSkill {
  origin: ManagedSkillOrigin;
  readOnly: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canToggle: boolean;
  suggested: boolean;
}

const MANAGED_SKILLS_QUERY_KEY = ["managed-skills"] as const;

function queryKey(part: string, backendId: string, orgId: string | null) {
  return [...MANAGED_SKILLS_QUERY_KEY, part, backendId, orgId ?? ""] as const;
}

function keyFor(skill: Pick<ManagedSkill, "name" | "slug">): string {
  return slugifySkillName(skill.slug || skill.name);
}

function mergeSkillSources(
  managed: ManagedSkill[],
  native: ManagedSkill[],
  catalog: ManagedSkill[],
  cloud: ManagedSkill[],
): ManagedSkillView[] {
  const views: ManagedSkillView[] = [];
  const seen = new Set<string>();

  for (const skill of managed) {
    const key = keyFor(skill);
    seen.add(key);
    views.push({
      ...skill,
      origin: "managed",
      readOnly: false,
      canEdit: true,
      canDelete: true,
      canToggle: true,
      suggested: false,
    });
  }

  for (const skill of native) {
    const key = keyFor(skill);
    if (seen.has(key)) continue;
    seen.add(key);
    views.push({
      ...skill,
      origin: "native",
      readOnly: false,
      canEdit: false,
      canDelete: true,
      canToggle: true,
      suggested: false,
    });
  }

  for (const skill of catalog) {
    const key = keyFor(skill);
    if (seen.has(key)) continue;
    seen.add(key);
    views.push({
      ...skill,
      origin: skill.kind === "cloud" ? "cloud" : "catalog",
      readOnly: true,
      canEdit: false,
      canDelete: false,
      canToggle: true,
      suggested: true,
    });
  }

  for (const skill of cloud) {
    const key = keyFor(skill);
    if (seen.has(key)) continue;
    seen.add(key);
    views.push({
      ...skill,
      origin: "cloud",
      readOnly: true,
      canEdit: false,
      canDelete: false,
      canToggle: true,
      suggested: true,
    });
  }

  return views;
}

export interface ManagedSkillsController {
  skills: ManagedSkillView[];
  managedSkills: ManagedSkill[];
  nativeSkills: ManagedSkill[];
  catalogSkills: ManagedSkill[];
  cloudSkills: ManagedSkill[];
  isLoading: boolean;
  isError: boolean;
  isRefetching: boolean;
  lastSyncedAt: string | null;
  isOnline: boolean;
  isBusy: boolean;
  refetch: () => Promise<void>;
  syncNow: () => Promise<void>;
  toggle: (skill: ManagedSkillView, enabled: boolean) => Promise<void>;
  remove: (skill: ManagedSkillView) => Promise<void>;
  duplicate: (skill: ManagedSkillView) => string | null;
  refresh: (skill: ManagedSkillView) => Promise<void>;
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = React.useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  React.useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export function useManagedSkills(): ManagedSkillsController {
  const { backend, orgId } = useActiveBackend();
  const queryClient = useQueryClient();
  const isCloud = backend.kind === "cloud";
  const isLocal = isLocalManagedSkillsBackend();
  const online = useOnlineStatus();
  const [localSyncedAt, setLocalSyncedAt] = React.useState<string | null>(null);

  const managedSkills = useManagedSkillsStore((state) => state.skills);
  const cloudCache = useManagedSkillsStore((state) => state.cloudCache);
  const lastSyncedAt = useManagedSkillsStore((state) => state.lastCloudSyncAt);
  const setCloudCache = useManagedSkillsStore((state) => state.setCloudCache);
  const storeToggle = useManagedSkillsStore((state) => state.toggleSkill);
  const storeDelete = useManagedSkillsStore((state) => state.deleteSkill);
  const storeDuplicate = useManagedSkillsStore((state) => state.duplicateSkill);
  const addSkill = useManagedSkillsStore((state) => state.addSkill);
  const markConflict = useManagedSkillsStore((state) => state.markConflict);

  const catalogQuery = useQuery({
    queryKey: queryKey("catalog", backend.id, orgId),
    queryFn: fetchCatalogManagedSkills,
    enabled: isLocal,
    staleTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
    meta: { disableToast: true },
  });

  const cloudQuery = useQuery({
    queryKey: queryKey("cloud", backend.id, orgId),
    queryFn: fetchCloudManagedSkills,
    enabled: isCloud,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    meta: { disableToast: true },
  });

  const nativeQuery = useQuery({
    queryKey: queryKey("native", backend.id, orgId),
    queryFn: listNativeInstalledSkillDetails,
    enabled: isLocal,
    staleTime: 1000 * 60 * 2,
    refetchOnWindowFocus: false,
    meta: { disableToast: true },
  });

  React.useEffect(() => {
    if (cloudQuery.data) setCloudCache(cloudQuery.data);
  }, [cloudQuery.data, setCloudCache]);

  React.useEffect(() => {
    if (!isCloud || !cloudQuery.data) return;
    for (const remote of cloudQuery.data) {
      const local = managedSkills.find(
        (skill) => keyFor(skill) === keyFor(remote),
      );
      const remoteUpdatedAt = Date.parse(remote.updatedAt);
      const acknowledgedAt = local?.remoteUpdatedAt
        ? Date.parse(local.remoteUpdatedAt)
        : Number.NaN;
      const remoteIsNewer = Number.isNaN(remoteUpdatedAt)
        ? Number.isNaN(acknowledgedAt)
        : Number.isNaN(acknowledgedAt) || remoteUpdatedAt > acknowledgedAt;
      const conflictIsStale =
        !local?.conflict ||
        compareSkillVersions(remote.version, local.conflict.remoteVersion) >
          0 ||
        (local.conflict.remoteUpdatedAt !== null &&
          remoteUpdatedAt > Date.parse(local.conflict.remoteUpdatedAt));
      if (
        local &&
        compareSkillVersions(remote.version, local.version) > 0 &&
        conflictIsStale &&
        remoteIsNewer
      ) {
        markConflict(local.id, {
          remoteName: remote.name,
          remoteVersion: remote.version,
          remoteUpdatedAt: remote.updatedAt,
          detectedAt: new Date().toISOString(),
        });
      }
    }
  }, [cloudQuery.data, isCloud, managedSkills, markConflict]);

  const nativeSkills = React.useMemo(
    () => (nativeQuery.data ?? []).map(nativeInstalledToManagedSkill),
    [nativeQuery.data],
  );
  const catalogSkills = catalogQuery.data ?? [];
  // The cache belongs to the Cloud backend; a local catalog is already complete.
  const cloudSkills = isCloud ? cloudCache : [];

  const skillEnablement = useSkillEnablement();
  const skills = React.useMemo(() => {
    const merged = mergeSkillSources(
      managedSkills,
      nativeSkills,
      catalogSkills,
      cloudSkills,
    );
    return merged.map((skill) => {
      if (skill.origin === "catalog" || skill.origin === "cloud") {
        const catalogSkill: SkillInfo = {
          name: skill.name,
          type: "knowledge",
          source: skill.sourceUrl,
        };
        return {
          ...skill,
          enabled: skillEnablement.isEnabled(catalogSkill),
          canToggle: !skillEnablement.isUnavailable,
        };
      }
      return skill;
    });
  }, [
    managedSkills,
    nativeSkills,
    catalogSkills,
    cloudSkills,
    skillEnablement.isEnabled,
    skillEnablement.isUnavailable,
  ]);

  const nativeMutation = useMutation({
    meta: { disableToast: true },
    mutationFn: async ({
      skill,
      enabled,
    }: {
      skill: ManagedSkillView;
      enabled: boolean;
    }) => {
      await setNativeSkillEnabled(skill.nativeName ?? skill.name, enabled);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKey("native", backend.id, orgId),
      });
    },
  });

  const nativeDeleteMutation = useMutation({
    meta: { disableToast: true },
    mutationFn: async (skill: ManagedSkillView) => {
      await uninstallNativeSkill(skill.nativeName ?? skill.name);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKey("native", backend.id, orgId),
      });
    },
  });

  const nativeRefreshMutation = useMutation({
    meta: { disableToast: true },
    mutationFn: async (skill: ManagedSkillView) => {
      await refreshNativeSkill(skill.nativeName ?? skill.name);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKey("native", backend.id, orgId),
      });
    },
  });

  const { refetch: refetchCatalog } = catalogQuery;
  const { refetch: refetchCloud } = cloudQuery;
  const { refetch: refetchNative } = nativeQuery;

  const refetch = React.useCallback(async () => {
    const requests: Promise<unknown>[] = [];
    if (isLocal) requests.push(refetchCatalog(), refetchNative());
    if (isCloud) requests.push(refetchCloud());
    await Promise.all(requests);
  }, [isCloud, isLocal, refetchCatalog, refetchCloud, refetchNative]);

  const syncNow = React.useCallback(async () => {
    if (isLocal) {
      await syncNativeSkills();
      setLocalSyncedAt(new Date().toISOString());
    }
    await refetch();
  }, [isLocal, refetch]);

  const { mutateAsync: toggleNative } = nativeMutation;
  const { mutateAsync: deleteNative } = nativeDeleteMutation;
  const { mutateAsync: refreshNative } = nativeRefreshMutation;

  const toggle = React.useCallback(
    async (skill: ManagedSkillView, enabled: boolean) => {
      if (skill.origin === "managed") {
        if (isLocal && skill.nativeName) {
          await setNativeSkillEnabled(skill.nativeName, enabled);
        }
        storeToggle(skill.id, enabled);
        return;
      }
      if (skill.origin === "native") {
        await toggleNative({ skill, enabled });
        return;
      }
      skillEnablement.setEnabled(skill.name, enabled);
    },
    [isLocal, toggleNative, skillEnablement, storeToggle],
  );

  const remove = React.useCallback(
    async (skill: ManagedSkillView) => {
      if (skill.origin === "managed") {
        if (isLocal && skill.nativeName) {
          await uninstallNativeSkill(skill.nativeName);
          await queryClient.invalidateQueries({
            queryKey: queryKey("native", backend.id, orgId),
          });
        }
        storeDelete(skill.id);
        return;
      }
      if (skill.origin === "native") {
        await deleteNative(skill);
        return;
      }
      throw new Error("READ_ONLY_SKILL");
    },
    [backend.id, deleteNative, isLocal, orgId, queryClient, storeDelete],
  );

  const duplicate = React.useCallback(
    (skill: ManagedSkillView) => {
      if (skill.origin === "managed") return storeDuplicate(skill.id);
      return addSkill({
        name: copySkillName(skill.name),
        description: skill.description,
        version: skill.version,
        triggers: skill.triggers,
        instructions:
          skill.instructions ||
          `# ${skill.name}\n\nWrite the skill instructions here.\n`,
        source: skill.origin === "cloud" ? "cloud" : "catalog",
        sourceUrl: skill.sourceUrl,
        sourceLabel: skill.sourceLabel,
        enabled: false,
      });
    },
    [addSkill, storeDuplicate],
  );

  const refresh = React.useCallback(
    async (skill: ManagedSkillView) => {
      if (skill.origin === "native" || (isLocal && skill.nativeName)) {
        await refreshNative(skill);
      }
    },
    [isLocal, refreshNative],
  );

  const isLoading =
    (isCloud && cloudQuery.isLoading) ||
    (isLocal && (catalogQuery.isLoading || nativeQuery.isLoading));
  const isError =
    cloudQuery.isError || catalogQuery.isError || nativeQuery.isError;

  return {
    skills,
    managedSkills,
    nativeSkills,
    catalogSkills,
    cloudSkills,
    isLoading,
    isError,
    isRefetching:
      cloudQuery.isRefetching ||
      catalogQuery.isRefetching ||
      nativeQuery.isRefetching,
    lastSyncedAt: isCloud ? lastSyncedAt : localSyncedAt,
    isOnline: online,
    isBusy:
      nativeMutation.isPending ||
      nativeDeleteMutation.isPending ||
      nativeRefreshMutation.isPending,
    refetch,
    syncNow,
    toggle,
    remove,
    duplicate,
    refresh,
  };
}

export function useActiveManagedSkills(): ManagedSkill[] {
  const { conversationId } = useOptionalConversationId();
  const skills = useManagedSkillsStore((state) => state.skills);
  const overrides = useManagedSkillsStore(
    (state) => state.conversationOverrides,
  );
  const override = conversationId ? overrides[conversationId] : undefined;
  return React.useMemo(
    () =>
      skills.filter(
        (skill) =>
          skill.instructions.trim().length > 0 &&
          isSkillActiveForConversation(skill, conversationId, override),
      ),
    [conversationId, override, skills],
  );
}
