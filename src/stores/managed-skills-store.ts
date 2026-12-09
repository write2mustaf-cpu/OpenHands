import { create } from "zustand";
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import {
  DEFAULT_MANAGED_SKILL_AUTO_CONFIG,
  type ManagedSkill,
  type ManagedSkillAutoConfig,
  type ManagedSkillBackup,
  ManagedSkillConversationOverride,
  ManagedSkillDraft,
  ManagedSkillInput,
  type ManagedSkillLastRun,
  type SkillImportMode,
  type SkillImportResult,
} from "#/types/managed-skill";
import {
  copySkillName,
  copySkillSlug,
  createManagedSkillFromInput,
  MANAGED_SKILL_LIMITS,
  normalizeSkillVersion,
  slugifySkillName,
  validateManagedSkillInput,
} from "#/utils/managed-skills";
import { randomUUID } from "#/utils/random-uuid";

export const MANAGED_SKILLS_STORAGE_KEY = "openhands-managed-skills";
export const MANAGED_SKILLS_BACKUP_KEY = "openhands-managed-skills-backup";
export const MANAGED_SKILLS_MAX_USAGE_LOG = 40;
export const MANAGED_SKILLS_MAX_CONVERSATIONS = 200;
export const MANAGED_SKILLS_MAX_SKILLS = 500;
export const MANAGED_SKILLS_MAX_OVERRIDE_IDS = 500;

const memoryStorage = new Map<string, string>();
const fallbackStorage: StateStorage = {
  getItem: (name) => memoryStorage.get(name) ?? null,
  setItem: (name, value) => {
    memoryStorage.set(name, value);
  },
  removeItem: (name) => {
    memoryStorage.delete(name);
  },
};

function createSafeStorage(): StateStorage {
  let base: StateStorage = fallbackStorage;
  if (typeof window !== "undefined") {
    try {
      base = window.localStorage;
    } catch {
      base = fallbackStorage;
    }
  }
  return {
    getItem: (name) => {
      try {
        return base.getItem(name);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        base.setItem(name, value);
      } catch {
        /* quota or privacy mode: the in-memory store still works */
      }
    },
    removeItem: (name) => {
      try {
        base.removeItem(name);
      } catch {
        /* storage unavailable */
      }
    },
  };
}

function now(): string {
  return new Date().toISOString();
}

function unique(values: string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}

function pruneRecord<T>(value: Record<string, T>): Record<string, T> {
  const entries = Object.entries(value);
  if (entries.length <= MANAGED_SKILLS_MAX_CONVERSATIONS) return value;
  return Object.fromEntries(entries.slice(-MANAGED_SKILLS_MAX_CONVERSATIONS));
}

function touchRecord<T>(
  record: Record<string, T>,
  key: string,
  value: T,
): Record<string, T> {
  const { [key]: _previous, ...rest } = record;
  return { ...rest, [key]: value };
}

function normalizeSkillKey(skill: Pick<ManagedSkill, "name" | "slug">): string {
  return slugifySkillName(skill.slug || skill.name);
}

export interface ManagedSkillsState {
  skills: ManagedSkill[];
  revision: number;
  conversationOverrides: Record<string, ManagedSkillConversationOverride>;
  lastRunByConversation: Record<string, ManagedSkillLastRun>;
  lastCloudSyncAt: string | null;
  cloudCache: ManagedSkill[];
  draft: ManagedSkillDraft | null;
  autoConfig: ManagedSkillAutoConfig;
}

export interface ManagedSkillsActions {
  addSkill: (input: ManagedSkillInput) => string | null;
  updateSkill: (id: string, patch: Partial<ManagedSkillInput>) => boolean;
  deleteSkill: (id: string) => void;
  toggleSkill: (id: string, enabled?: boolean) => void;
  bulkToggle: (ids: string[], enabled: boolean) => void;
  bulkDelete: (ids: string[]) => void;
  duplicateSkill: (id: string) => string | null;
  recordUsage: (
    skillIds: string[],
    conversationId: string | null,
    message: string,
  ) => void;
  clearLastRun: (conversationId: string) => void;
  setConversationSkill: (
    conversationId: string,
    skillId: string,
    enabled: boolean,
  ) => void;
  clearConversationOverrides: (conversationId: string) => void;
  setCloudCache: (skills: ManagedSkill[], syncedAt?: string) => void;
  clearCloudCache: () => void;
  setUpdateAvailable: (id: string, version: string | null) => void;
  markConflict: (id: string, conflict: ManagedSkill["conflict"]) => void;
  clearConflict: (
    id: string,
    acknowledgedRemoteUpdatedAt?: string | null,
  ) => void;
  setDraft: (draft: ManagedSkillDraft | null) => void;
  setAutoConfig: (patch: Partial<ManagedSkillAutoConfig>) => void;
  exportBackup: () => ManagedSkillBackup;
  importBackup: (
    backup: ManagedSkillBackup,
    mode: SkillImportMode,
  ) => SkillImportResult;
}

export type ManagedSkillsStore = ManagedSkillsState & ManagedSkillsActions;

const MANAGED_SKILL_KINDS: ManagedSkill["kind"][] = [
  "local",
  "cloud",
  "installed",
];

const MANAGED_SKILL_SOURCES: ManagedSkill["source"][] = [
  "manual",
  "github",
  "file",
  "text",
  "cloud",
  "catalog",
  "native",
  "auto",
];

const INITIAL_STATE: ManagedSkillsState = {
  skills: [],
  revision: 0,
  conversationOverrides: {},
  lastRunByConversation: {},
  lastCloudSyncAt: null,
  cloudCache: [],
  draft: null,
  autoConfig: { ...DEFAULT_MANAGED_SKILL_AUTO_CONFIG },
};

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asTimestamp(value: unknown): string {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? value
    : now();
}

function asNullableVersion(value: unknown): string | null {
  const version = asNullableString(value);
  return version ? version.slice(0, MANAGED_SKILL_LIMITS.version) : null;
}

function asNullableTimestamp(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? value
    : null;
}

function sanitizePersistedSkill(value: unknown): ManagedSkill | null {
  if (!value || typeof value !== "object") return null;
  const skill = value as Partial<ManagedSkill>;
  if (
    typeof skill.name !== "string" ||
    typeof skill.instructions !== "string"
  ) {
    return null;
  }
  const name = skill.name.trim().slice(0, MANAGED_SKILL_LIMITS.name);
  if (!name) return null;
  return {
    id: (asNullableString(skill.id) ?? randomUUID()).slice(0, 128),
    name,
    slug: slugifySkillName(asString(skill.slug) || name),
    description: asString(skill.description).slice(
      0,
      MANAGED_SKILL_LIMITS.description,
    ),
    version: normalizeSkillVersion(
      asString(skill.version).slice(0, MANAGED_SKILL_LIMITS.version),
    ),
    kind: MANAGED_SKILL_KINDS.includes(skill.kind as ManagedSkill["kind"])
      ? (skill.kind as ManagedSkill["kind"])
      : "local",
    source: MANAGED_SKILL_SOURCES.includes(
      skill.source as ManagedSkill["source"],
    )
      ? (skill.source as ManagedSkill["source"])
      : "manual",
    sourceUrl: asNullableString(skill.sourceUrl)?.slice(0, 2_048) ?? null,
    sourceLabel: asNullableString(skill.sourceLabel)?.slice(0, 512) ?? null,
    triggers: Array.isArray(skill.triggers)
      ? skill.triggers
          .filter((entry): entry is string => typeof entry === "string")
          .filter((entry, index, list) => list.indexOf(entry) === index)
          .slice(0, MANAGED_SKILL_LIMITS.triggers)
          .map((entry) => entry.trim().slice(0, MANAGED_SKILL_LIMITS.trigger))
          .filter(Boolean)
      : [],
    instructions: skill.instructions.slice(
      0,
      MANAGED_SKILL_LIMITS.instructions,
    ),
    enabled: typeof skill.enabled === "boolean" ? skill.enabled : true,
    createdAt: asTimestamp(skill.createdAt),
    updatedAt: asTimestamp(skill.updatedAt),
    usageCount:
      typeof skill.usageCount === "number" && Number.isFinite(skill.usageCount)
        ? Math.min(1_000_000, Math.max(0, Math.floor(skill.usageCount)))
        : 0,
    lastUsedAt: asNullableTimestamp(skill.lastUsedAt),
    usageLog: Array.isArray(skill.usageLog)
      ? skill.usageLog
          .filter(
            (entry): entry is ManagedSkill["usageLog"][number] =>
              Boolean(entry) &&
              typeof entry === "object" &&
              typeof entry.at === "string" &&
              Number.isFinite(Date.parse(entry.at)) &&
              typeof entry.message === "string" &&
              (entry.conversationId === null ||
                typeof entry.conversationId === "string"),
          )
          .slice(0, MANAGED_SKILLS_MAX_USAGE_LOG)
          .map((entry) => ({
            at: entry.at,
            conversationId: entry.conversationId?.slice(0, 128) ?? null,
            message: entry.message.slice(0, 160),
          }))
      : [],
    nativeName:
      asNullableString(skill.nativeName)?.slice(0, MANAGED_SKILL_LIMITS.name) ??
      null,
    installedAt: asNullableTimestamp(skill.installedAt),
    remoteUpdatedAt: asNullableTimestamp(skill.remoteUpdatedAt),
    updateAvailableVersion: asNullableVersion(skill.updateAvailableVersion),
    updateCheckedAt: asNullableTimestamp(skill.updateCheckedAt),
    conflict:
      skill.conflict &&
      typeof skill.conflict === "object" &&
      typeof skill.conflict.remoteName === "string" &&
      typeof skill.conflict.remoteVersion === "string" &&
      typeof skill.conflict.detectedAt === "string"
        ? {
            remoteName: skill.conflict.remoteName.slice(
              0,
              MANAGED_SKILL_LIMITS.name,
            ),
            remoteVersion: skill.conflict.remoteVersion.slice(
              0,
              MANAGED_SKILL_LIMITS.version,
            ),
            remoteUpdatedAt: asNullableTimestamp(
              skill.conflict.remoteUpdatedAt,
            ),
            detectedAt: asTimestamp(skill.conflict.detectedAt),
          }
        : null,
    autoGenerated: skill.autoGenerated === true,
    autoGeneratedReason:
      asNullableString(skill.autoGeneratedReason)?.slice(0, 160) ?? null,
  };
}

function sanitizeSkillList(value: unknown): ManagedSkill[] {
  if (!Array.isArray(value)) return [];
  const skills: ManagedSkill[] = [];
  const keys = new Set<string>();
  const ids = new Set<string>();
  for (const entry of value) {
    const sanitized = sanitizePersistedSkill(entry);
    if (!sanitized) continue;
    const key = normalizeSkillKey(sanitized);
    if (keys.has(key)) continue;
    const skill = ids.has(sanitized.id)
      ? { ...sanitized, id: randomUUID() }
      : sanitized;
    keys.add(key);
    ids.add(skill.id);
    skills.push(skill);
    if (skills.length >= MANAGED_SKILLS_MAX_SKILLS) break;
  }
  return skills;
}

function sanitizeOverrides(
  value: unknown,
): Record<string, ManagedSkillConversationOverride> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, ManagedSkillConversationOverride> = {};
  for (const [rawConversationId, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== "object") continue;
    const conversationId = rawConversationId.slice(0, 128);
    if (!conversationId) continue;
    const override = entry as Partial<ManagedSkillConversationOverride>;
    const enabled = Array.isArray(override.enabled)
      ? override.enabled
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.slice(0, 128))
          .slice(0, MANAGED_SKILLS_MAX_OVERRIDE_IDS)
      : [];
    const disabled = Array.isArray(override.disabled)
      ? override.disabled
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.slice(0, 128))
          .slice(0, MANAGED_SKILLS_MAX_OVERRIDE_IDS)
      : [];
    if (enabled.length > 0 || disabled.length > 0) {
      result[conversationId] = { enabled, disabled };
    }
  }
  return pruneRecord(result);
}

function sanitizeLastRuns(value: unknown): Record<string, ManagedSkillLastRun> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, ManagedSkillLastRun> = {};
  for (const [rawConversationId, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== "object") continue;
    const conversationId = rawConversationId.slice(0, 128);
    if (!conversationId) continue;
    const run = entry as Partial<ManagedSkillLastRun>;
    const skillIds = Array.isArray(run.skillIds)
      ? run.skillIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.slice(0, 128))
          .slice(0, MANAGED_SKILLS_MAX_OVERRIDE_IDS)
      : [];
    if (skillIds.length > 0) {
      result[conversationId] = {
        skillIds,
        at: asTimestamp(run.at),
      };
    }
  }
  return pruneRecord(result);
}

function sanitizeDraft(value: unknown): ManagedSkillDraft | null {
  if (!value || typeof value !== "object") return null;
  const draft = value as Partial<ManagedSkillDraft>;
  if (
    typeof draft.name !== "string" ||
    typeof draft.description !== "string" ||
    typeof draft.version !== "string" ||
    typeof draft.triggersText !== "string" ||
    typeof draft.instructions !== "string"
  ) {
    return null;
  }
  return {
    id: asNullableString(draft.id)?.slice(0, 128) ?? null,
    name: draft.name.slice(0, MANAGED_SKILL_LIMITS.name),
    description: draft.description.slice(0, MANAGED_SKILL_LIMITS.description),
    version:
      draft.version.trim().slice(0, MANAGED_SKILL_LIMITS.version) || "1.0.0",
    triggersText: draft.triggersText.slice(0, 2_000),
    instructions: draft.instructions.slice(
      0,
      MANAGED_SKILL_LIMITS.instructions,
    ),
    updatedAt: asTimestamp(draft.updatedAt),
  };
}

function sanitizeAutoConfig(value: unknown): ManagedSkillAutoConfig {
  const stored =
    value && typeof value === "object"
      ? (value as Partial<ManagedSkillAutoConfig>)
      : {};
  return {
    enabled:
      typeof stored.enabled === "boolean"
        ? stored.enabled
        : DEFAULT_MANAGED_SKILL_AUTO_CONFIG.enabled,
    createMissing:
      typeof stored.createMissing === "boolean"
        ? stored.createMissing
        : DEFAULT_MANAGED_SKILL_AUTO_CONFIG.createMissing,
    enableMatches:
      typeof stored.enableMatches === "boolean"
        ? stored.enableMatches
        : DEFAULT_MANAGED_SKILL_AUTO_CONFIG.enableMatches,
    maxGenerated:
      typeof stored.maxGenerated === "number" &&
      Number.isFinite(stored.maxGenerated)
        ? Math.min(100, Math.max(0, Math.floor(stored.maxGenerated)))
        : DEFAULT_MANAGED_SKILL_AUTO_CONFIG.maxGenerated,
  };
}

function pruneSkillReferences(
  state: Pick<
    ManagedSkillsState,
    "conversationOverrides" | "lastRunByConversation" | "draft"
  >,
  remainingIds: Set<string>,
): Pick<
  ManagedSkillsState,
  "conversationOverrides" | "lastRunByConversation" | "draft"
> {
  const conversationOverrides: Record<
    string,
    ManagedSkillConversationOverride
  > = {};
  for (const [conversationId, override] of Object.entries(
    state.conversationOverrides,
  )) {
    const enabled = override.enabled.filter((id) => remainingIds.has(id));
    const disabled = override.disabled.filter((id) => remainingIds.has(id));
    if (enabled.length > 0 || disabled.length > 0) {
      conversationOverrides[conversationId] = { enabled, disabled };
    }
  }
  const lastRunByConversation: Record<string, ManagedSkillLastRun> = {};
  for (const [conversationId, run] of Object.entries(
    state.lastRunByConversation,
  )) {
    const skillIds = run.skillIds.filter((id) => remainingIds.has(id));
    if (skillIds.length > 0) {
      lastRunByConversation[conversationId] = { ...run, skillIds };
    }
  }
  return {
    conversationOverrides: pruneRecord(conversationOverrides),
    lastRunByConversation: pruneRecord(lastRunByConversation),
    draft:
      state.draft?.id && !remainingIds.has(state.draft.id) ? null : state.draft,
  };
}

function dedupeByName(skills: ManagedSkill[]): ManagedSkill[] {
  const byKey = new Map<string, ManagedSkill>();
  for (const skill of skills) {
    const key = normalizeSkillKey(skill);
    const existing = byKey.get(key);
    if (
      !existing ||
      Date.parse(skill.updatedAt) > Date.parse(existing.updatedAt)
    ) {
      byKey.set(key, skill);
    }
  }
  return [...byKey.values()];
}

export const useManagedSkillsStore = create<ManagedSkillsStore>()(
  persist(
    (set, get) => ({
      ...INITIAL_STATE,

      addSkill: (input) => {
        if (get().skills.length >= MANAGED_SKILLS_MAX_SKILLS) return null;
        const validation = validateManagedSkillInput(input);
        if (!validation.valid) return null;
        const timestamp = now();
        const requestedId = (input.id?.trim() || randomUUID()).slice(0, 128);
        const id = get().skills.some((skill) => skill.id === requestedId)
          ? randomUUID()
          : requestedId;
        const skill = createManagedSkillFromInput(input, id, timestamp);
        const key = normalizeSkillKey(skill);
        if (
          get().skills.some((existing) => normalizeSkillKey(existing) === key)
        ) {
          return null;
        }
        set((state) => ({
          skills: [skill, ...state.skills],
          revision: state.revision + 1,
        }));
        return skill.id;
      },

      updateSkill: (id, patch) => {
        const existing = get().skills.find((skill) => skill.id === id);
        if (!existing) return false;
        const { id: _ignoredId, ...safePatch } = patch;
        const next: ManagedSkill = {
          ...existing,
          ...safePatch,
          name: (safePatch.name ?? existing.name)
            .trim()
            .slice(0, MANAGED_SKILL_LIMITS.name),
          description: (safePatch.description ?? existing.description)
            .trim()
            .slice(0, MANAGED_SKILL_LIMITS.description),
          version:
            (safePatch.version ?? existing.version)
              .trim()
              .slice(0, MANAGED_SKILL_LIMITS.version) || "1.0.0",
          triggers: unique(
            (safePatch.triggers ?? existing.triggers)
              .map((trigger) =>
                trigger.trim().slice(0, MANAGED_SKILL_LIMITS.trigger),
              )
              .filter(Boolean),
          ).slice(0, MANAGED_SKILL_LIMITS.triggers),
          instructions: (safePatch.instructions ?? existing.instructions)
            .trim()
            .slice(0, MANAGED_SKILL_LIMITS.instructions),
          slug: slugifySkillName(
            (safePatch.name ?? existing.name).trim() || existing.name,
          ),
          updateAvailableVersion: null,
          updateCheckedAt: null,
          updatedAt: now(),
        };
        const validation = validateManagedSkillInput(next);
        if (!validation.valid) return false;
        const key = normalizeSkillKey(next);
        if (
          get().skills.some(
            (skill) => skill.id !== id && normalizeSkillKey(skill) === key,
          )
        ) {
          return false;
        }
        set((state) => ({
          skills: state.skills.map((skill) => (skill.id === id ? next : skill)),
          revision: state.revision + 1,
        }));
        return true;
      },

      deleteSkill: (id) => {
        set((state) => {
          if (!state.skills.some((skill) => skill.id === id)) return state;
          const skills = state.skills.filter((skill) => skill.id !== id);
          return {
            skills,
            revision: state.revision + 1,
            ...pruneSkillReferences(
              state,
              new Set(skills.map((skill) => skill.id)),
            ),
          };
        });
      },

      toggleSkill: (id, enabled) => {
        const existing = get().skills.find((skill) => skill.id === id);
        if (!existing) return;
        const nextEnabled = enabled ?? !existing.enabled;
        if (existing.enabled === nextEnabled) return;
        set((state) => ({
          skills: state.skills.map((skill) =>
            skill.id === id
              ? { ...skill, enabled: nextEnabled, updatedAt: now() }
              : skill,
          ),
          revision: state.revision + 1,
        }));
      },

      bulkToggle: (ids, enabled) => {
        const target = new Set(ids);
        set((state) => {
          let changed = false;
          const skills = state.skills.map((skill) => {
            if (!target.has(skill.id) || skill.enabled === enabled)
              return skill;
            changed = true;
            return { ...skill, enabled, updatedAt: now() };
          });
          return changed ? { skills, revision: state.revision + 1 } : state;
        });
      },

      bulkDelete: (ids) => {
        const target = new Set(ids);
        set((state) => {
          const skills = state.skills.filter((skill) => !target.has(skill.id));
          if (skills.length === state.skills.length) return state;
          return {
            skills,
            revision: state.revision + 1,
            ...pruneSkillReferences(
              state,
              new Set(skills.map((skill) => skill.id)),
            ),
          };
        });
      },

      duplicateSkill: (id) => {
        if (get().skills.length >= MANAGED_SKILLS_MAX_SKILLS) return null;
        const source = get().skills.find((skill) => skill.id === id);
        if (!source) return null;
        const timestamp = now();
        const copy: ManagedSkill = {
          ...source,
          id: randomUUID(),
          name: copySkillName(source.name),
          slug: copySkillSlug(source.slug || source.name),
          createdAt: timestamp,
          updatedAt: timestamp,
          usageCount: 0,
          lastUsedAt: null,
          usageLog: [],
          enabled: false,
          nativeName: null,
          installedAt: null,
          remoteUpdatedAt: null,
          updateAvailableVersion: null,
          updateCheckedAt: null,
          conflict: null,
          autoGenerated: false,
          autoGeneratedReason: null,
        };
        const key = normalizeSkillKey(copy);
        if (get().skills.some((skill) => normalizeSkillKey(skill) === key)) {
          return null;
        }
        set((state) => ({
          skills: [copy, ...state.skills],
          revision: state.revision + 1,
        }));
        return copy.id;
      },

      recordUsage: (skillIds, conversationId, message) => {
        const targetIds = unique(skillIds);
        if (targetIds.length === 0) return;
        const target = new Set(targetIds);
        const timestamp = now();
        set((state) => ({
          skills: state.skills.map((skill) =>
            target.has(skill.id)
              ? {
                  ...skill,
                  usageCount: Math.min(1_000_000, skill.usageCount + 1),
                  lastUsedAt: timestamp,
                  usageLog: [
                    {
                      at: timestamp,
                      conversationId,
                      message: message.slice(0, 160),
                    },
                    ...skill.usageLog,
                  ].slice(0, MANAGED_SKILLS_MAX_USAGE_LOG),
                }
              : skill,
          ),
          lastRunByConversation: conversationId
            ? pruneRecord(
                touchRecord(state.lastRunByConversation, conversationId, {
                  skillIds: targetIds,
                  at: timestamp,
                }),
              )
            : state.lastRunByConversation,
        }));
      },

      clearLastRun: (conversationId) => {
        set((state) => {
          if (!(conversationId in state.lastRunByConversation)) return state;
          const { [conversationId]: _removed, ...rest } =
            state.lastRunByConversation;
          return { lastRunByConversation: rest };
        });
      },

      setConversationSkill: (conversationId, skillId, enabled) => {
        set((state) => {
          const current = state.conversationOverrides[conversationId] ?? {
            enabled: [],
            disabled: [],
          };
          const matchesGlobal =
            state.skills.find((skill) => skill.id === skillId)?.enabled ===
            enabled;
          const next: ManagedSkillConversationOverride = matchesGlobal
            ? {
                enabled: current.enabled.filter((id) => id !== skillId),
                disabled: current.disabled.filter((id) => id !== skillId),
              }
            : enabled
              ? {
                  enabled: unique([...current.enabled, skillId]),
                  disabled: current.disabled.filter((id) => id !== skillId),
                }
              : {
                  enabled: current.enabled.filter((id) => id !== skillId),
                  disabled: unique([...current.disabled, skillId]),
                };
          const overrides =
            next.enabled.length === 0 && next.disabled.length === 0
              ? Object.fromEntries(
                  Object.entries(state.conversationOverrides).filter(
                    ([key]) => key !== conversationId,
                  ),
                )
              : touchRecord(state.conversationOverrides, conversationId, next);
          return {
            conversationOverrides: pruneRecord(overrides),
            revision: state.revision + 1,
          };
        });
      },

      clearConversationOverrides: (conversationId) => {
        set((state) => {
          if (!(conversationId in state.conversationOverrides)) return state;
          const { [conversationId]: _removed, ...rest } =
            state.conversationOverrides;
          return {
            conversationOverrides: rest,
            revision: state.revision + 1,
          };
        });
      },

      setCloudCache: (skills, syncedAt = now()) => {
        set({
          cloudCache: dedupeByName(skills).slice(0, MANAGED_SKILLS_MAX_SKILLS),
          lastCloudSyncAt: syncedAt,
        });
      },

      clearCloudCache: () => {
        set({ cloudCache: [], lastCloudSyncAt: null });
      },

      setUpdateAvailable: (id, version) => {
        set((state) => ({
          skills: state.skills.map((skill) =>
            skill.id === id
              ? {
                  ...skill,
                  updateAvailableVersion: version,
                  updateCheckedAt: now(),
                }
              : skill,
          ),
        }));
      },

      markConflict: (id, conflict) => {
        set((state) => ({
          skills: state.skills.map((skill) =>
            skill.id === id ? { ...skill, conflict } : skill,
          ),
        }));
      },

      clearConflict: (id, acknowledgedRemoteUpdatedAt) => {
        set((state) => ({
          skills: state.skills.map((skill) =>
            skill.id === id
              ? {
                  ...skill,
                  conflict: null,
                  remoteUpdatedAt:
                    acknowledgedRemoteUpdatedAt ?? skill.remoteUpdatedAt,
                }
              : skill,
          ),
        }));
      },

      setDraft: (draft) => {
        set({ draft: draft ? sanitizeDraft(draft) : null });
      },

      setAutoConfig: (patch) => {
        set((state) => ({
          autoConfig: sanitizeAutoConfig({ ...state.autoConfig, ...patch }),
        }));
      },

      exportBackup: () => ({
        version: 1,
        exportedAt: now(),
        skills: get().skills,
      }),

      importBackup: (backup, mode) => {
        const result: SkillImportResult = {
          imported: 0,
          skipped: 0,
          replaced: 0,
          errors: [],
        };
        const incoming = Array.isArray(backup?.skills)
          ? backup.skills.slice(0, MANAGED_SKILLS_MAX_SKILLS)
          : [];
        const valid: ManagedSkill[] = [];

        for (const skill of incoming) {
          if (
            !skill ||
            typeof skill !== "object" ||
            typeof skill.name !== "string" ||
            typeof skill.instructions !== "string"
          ) {
            result.errors.push(
              typeof skill?.name === "string"
                ? skill.name.slice(0, MANAGED_SKILL_LIMITS.name)
                : "unknown",
            );
            continue;
          }
          const validation = validateManagedSkillInput({
            name: skill.name,
            description:
              typeof skill.description === "string" ? skill.description : "",
            version:
              typeof skill.version === "string" ? skill.version : "1.0.0",
            triggers: Array.isArray(skill.triggers)
              ? skill.triggers.filter(
                  (trigger): trigger is string => typeof trigger === "string",
                )
              : [],
            instructions: skill.instructions,
          });
          if (!validation.valid) {
            result.errors.push(skill.name.slice(0, MANAGED_SKILL_LIMITS.name));
            continue;
          }
          const sanitized = sanitizePersistedSkill(skill);
          if (!sanitized) {
            result.errors.push(skill.name.slice(0, MANAGED_SKILL_LIMITS.name));
            continue;
          }
          valid.push(sanitized);
        }

        const uniqueIds = new Set<string>();
        for (let index = 0; index < valid.length; index += 1) {
          if (uniqueIds.has(valid[index].id)) {
            valid[index] = { ...valid[index], id: randomUUID() };
          }
          uniqueIds.add(valid[index].id);
        }

        if (mode === "replace") {
          if (valid.length === 0) return result;
          const deduped = dedupeByName(valid);
          const usedIds = new Set<string>();
          const skills = deduped.map((skill) => {
            if (usedIds.has(skill.id)) {
              const next = { ...skill, id: randomUUID() };
              usedIds.add(next.id);
              return next;
            }
            usedIds.add(skill.id);
            return skill;
          });
          result.replaced = get().skills.length;
          result.imported = skills.length;
          result.skipped = valid.length - skills.length;
          const remainingIds = new Set(skills.map((skill) => skill.id));
          set((state) => ({
            skills,
            revision: state.revision + 1,
            ...pruneSkillReferences(state, remainingIds),
          }));
          return result;
        }

        const existingSkills = get().skills;
        const existing = new Map(
          existingSkills.map((skill) => [normalizeSkillKey(skill), skill]),
        );
        const usedIds = new Set(existingSkills.map((skill) => skill.id));
        const additions: ManagedSkill[] = [];
        for (const skill of valid) {
          const key = normalizeSkillKey(skill);
          if (existing.has(key)) {
            result.skipped += 1;
            continue;
          }
          const nextSkill = usedIds.has(skill.id)
            ? { ...skill, id: randomUUID() }
            : skill;
          usedIds.add(nextSkill.id);
          additions.push(nextSkill);
          existing.set(key, nextSkill);
          result.imported += 1;
        }
        if (additions.length > 0) {
          set((state) => ({
            skills: [...additions, ...state.skills],
            revision: state.revision + 1,
          }));
        }
        return result;
      },
    }),
    {
      name: MANAGED_SKILLS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => ({
        skills: state.skills,
        revision: state.revision,
        conversationOverrides: state.conversationOverrides,
        lastRunByConversation: state.lastRunByConversation,
        lastCloudSyncAt: state.lastCloudSyncAt,
        cloudCache: state.cloudCache,
        draft: state.draft,
        autoConfig: state.autoConfig,
      }),
      merge: (persisted, current) => {
        const stored = persisted as Partial<ManagedSkillsState> | undefined;
        return {
          ...current,
          revision:
            typeof stored?.revision === "number" &&
            Number.isFinite(stored.revision)
              ? stored.revision
              : current.revision,
          skills: sanitizeSkillList(stored?.skills),
          conversationOverrides: sanitizeOverrides(
            stored?.conversationOverrides,
          ),
          lastRunByConversation: sanitizeLastRuns(
            stored?.lastRunByConversation,
          ),
          lastCloudSyncAt: asNullableTimestamp(stored?.lastCloudSyncAt),
          cloudCache: sanitizeSkillList(stored?.cloudCache),
          draft: sanitizeDraft(stored?.draft),
          autoConfig: sanitizeAutoConfig(stored?.autoConfig),
        };
      },
    },
  ),
);

export function activeManagedSkillsForConversation(
  state: ManagedSkillsState,
  conversationId: string | null,
): ManagedSkill[] {
  const override = conversationId
    ? state.conversationOverrides[conversationId]
    : undefined;
  const forcedOn = new Set(override?.enabled ?? []);
  const forcedOff = new Set(override?.disabled ?? []);
  return state.skills.filter(
    (skill) =>
      skill.instructions.trim().length > 0 &&
      (skill.enabled || forcedOn.has(skill.id)) &&
      !forcedOff.has(skill.id),
  );
}

export function isSkillActiveForConversation(
  skill: ManagedSkill,
  conversationId: string | null,
  override: ManagedSkillConversationOverride | undefined,
): boolean {
  if (!conversationId || !override) return skill.enabled;
  if (override.disabled.includes(skill.id)) return false;
  if (override.enabled.includes(skill.id)) return true;
  return skill.enabled;
}

/** Test helper: reset all managed-skill state without touching storage keys. */
export function resetManagedSkillsStoreForTests(): void {
  useManagedSkillsStore.setState(INITIAL_STATE);
}
