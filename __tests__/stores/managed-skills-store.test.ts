import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MANAGED_SKILL_AUTO_CONFIG,
  type ManagedSkillBackup,
} from "#/types/managed-skill";
import {
  activeManagedSkillsForConversation,
  MANAGED_SKILLS_MAX_USAGE_LOG,
  useManagedSkillsStore,
} from "#/stores/managed-skills-store";
import { MANAGED_SKILL_LIMITS } from "#/utils/managed-skills";

const initialState = {
  skills: [],
  revision: 0,
  conversationOverrides: {},
  lastRunByConversation: {},
  lastCloudSyncAt: null,
  cloudCache: [],
  draft: null,
  autoConfig: { ...DEFAULT_MANAGED_SKILL_AUTO_CONFIG },
};

function resetStore() {
  useManagedSkillsStore.setState(initialState);
}

function addSkill(name: string, overrides: Record<string, unknown> = {}) {
  const id = useManagedSkillsStore.getState().addSkill({
    name,
    description: `${name} description`,
    instructions: `Use ${name}.`,
    triggers: [name.toLowerCase()],
    ...overrides,
  });
  if (!id) throw new Error("skill was not added");
  return id;
}

describe("managed skills store", () => {
  beforeEach(resetStore);

  it("sanitizes malformed persisted skills during hydration", async () => {
    localStorage.setItem(
      "openhands-managed-skills",
      JSON.stringify({
        version: 1,
        state: {
          skills: [
            {
              name: "Legacy",
              instructions: "Keep going.",
              triggers: "not-an-array",
              kind: "bogus",
              source: "bogus",
              usageLog: [{ broken: true }],
            },
          ],
          revision: 4,
        },
      }),
    );

    await useManagedSkillsStore.persist.rehydrate();

    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      id: expect.any(String),
      name: "Legacy",
      slug: "legacy",
      kind: "local",
      source: "manual",
      enabled: true,
      triggers: [],
      usageLog: [],
    });
  });

  it("drops nameless persisted skills and caps oversized fields", async () => {
    localStorage.setItem(
      "openhands-managed-skills",
      JSON.stringify({
        version: 1,
        state: {
          skills: [
            { name: "   ", instructions: "Missing a name." },
            {
              name: "Long",
              instructions: "i".repeat(30_000),
              description: "d".repeat(1_000),
              triggers: Array.from(
                { length: 30 },
                (_, index) => `trigger-${index}-${"t".repeat(100)}`,
              ),
              usageCount: -5,
              usageLog: Array.from({ length: 50 }, () => ({
                at: "2026-01-01T00:00:00.000Z",
                conversationId: null,
                message: "m".repeat(300),
              })),
            },
          ],
        },
      }),
    );

    await useManagedSkillsStore.persist.rehydrate();

    const skills = useManagedSkillsStore.getState().skills;
    expect(skills).toHaveLength(1);
    expect(skills[0].name).toBe("Long");
    expect(skills[0].instructions).toHaveLength(
      MANAGED_SKILL_LIMITS.instructions,
    );
    expect(skills[0].description).toHaveLength(
      MANAGED_SKILL_LIMITS.description,
    );
    expect(skills[0].triggers).toHaveLength(MANAGED_SKILL_LIMITS.triggers);
    expect(skills[0].triggers[0]).toHaveLength(MANAGED_SKILL_LIMITS.trigger);
    expect(skills[0].usageCount).toBe(0);
    expect(skills[0].usageLog).toHaveLength(MANAGED_SKILLS_MAX_USAGE_LOG);
    expect(skills[0].usageLog[0].message).toHaveLength(160);
  });

  it("rejects a second skill with the same slug instead of replacing it", () => {
    addSkill("Review");

    const duplicateId = useManagedSkillsStore.getState().addSkill({
      name: "review",
      description: "Another",
      instructions: "Different.",
    });

    expect(duplicateId).toBeNull();
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
  });

  it("generates an id when the requested id is blank", () => {
    const id = addSkill("Review", { id: "   " });

    expect(id.trim()).not.toBe("");
    expect(useManagedSkillsStore.getState().skills[0].id).toBe(id);
  });

  it("does not duplicate a skill twice under the same copy name", () => {
    const id = addSkill("Review");

    expect(useManagedSkillsStore.getState().duplicateSkill(id)).not.toBeNull();
    expect(useManagedSkillsStore.getState().duplicateSkill(id)).toBeNull();
  });

  it("acknowledges a remote version when a conflict is kept local", () => {
    const id = addSkill("Review");
    const remoteUpdatedAt = "2026-01-02T00:00:00.000Z";
    useManagedSkillsStore.getState().markConflict(id, {
      remoteName: "Review",
      remoteVersion: "2.0.0",
      remoteUpdatedAt,
      detectedAt: "2026-01-03T00:00:00.000Z",
    });

    useManagedSkillsStore.getState().clearConflict(id, remoteUpdatedAt);

    const skill = useManagedSkillsStore.getState().skills[0];
    expect(skill.conflict).toBeNull();
    expect(skill.remoteUpdatedAt).toBe(remoteUpdatedAt);
  });

  it("refuses to rename a skill onto another skill's name", () => {
    addSkill("Review");
    const otherId = addSkill("Deploy");

    expect(
      useManagedSkillsStore.getState().updateSkill(otherId, { name: "Review" }),
    ).toBe(false);
    expect(
      useManagedSkillsStore
        .getState()
        .skills.find((skill) => skill.id === otherId)?.name,
    ).toBe("Deploy");
  });

  it("clamps auto-skill settings and records generated metadata", () => {
    useManagedSkillsStore.getState().setAutoConfig({
      enabled: false,
      maxGenerated: 9_999,
    });
    const id = addSkill("Auto review", {
      source: "auto",
      autoGenerated: true,
      autoGeneratedReason: "Review this change",
    });

    const state = useManagedSkillsStore.getState();
    expect(state.autoConfig).toMatchObject({
      enabled: false,
      maxGenerated: 100,
    });
    expect(state.skills[0]).toMatchObject({
      id,
      source: "auto",
      autoGenerated: true,
      autoGeneratedReason: "Review this change",
    });

    const copyId = state.duplicateSkill(id);
    const copy = useManagedSkillsStore
      .getState()
      .skills.find((skill) => skill.id === copyId);
    expect(copy).toMatchObject({
      autoGenerated: false,
      autoGeneratedReason: null,
    });
  });

  it("adds, updates, toggles, and deletes a skill", () => {
    const id = addSkill("Review");

    useManagedSkillsStore.getState().updateSkill(id, {
      description: "Updated description",
      version: "2.0.0",
    });
    useManagedSkillsStore.getState().toggleSkill(id, false);

    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      id,
      name: "Review",
      description: "Updated description",
      version: "2.0.0",
      enabled: false,
    });

    useManagedSkillsStore.getState().deleteSkill(id);
    expect(useManagedSkillsStore.getState().skills).toEqual([]);
  });

  it("caches cloud skills and tracks update and conflict metadata", () => {
    const id = addSkill("Review");
    const cloudSkill = {
      ...useManagedSkillsStore.getState().skills[0],
      id: "cloud-1",
    };

    useManagedSkillsStore
      .getState()
      .setCloudCache([cloudSkill], "2026-02-01T00:00:00.000Z");
    useManagedSkillsStore.getState().setUpdateAvailable(id, "2.0.0");
    useManagedSkillsStore.getState().markConflict(id, {
      remoteName: "Review",
      remoteVersion: "2.0.0",
      remoteUpdatedAt: null,
      detectedAt: "2026-02-01T00:00:00.000Z",
    });

    expect(useManagedSkillsStore.getState()).toMatchObject({
      lastCloudSyncAt: "2026-02-01T00:00:00.000Z",
      cloudCache: [cloudSkill],
    });
    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      updateAvailableVersion: "2.0.0",
      conflict: { remoteVersion: "2.0.0" },
    });

    useManagedSkillsStore.getState().clearConflict(id);
    expect(useManagedSkillsStore.getState().skills[0].conflict).toBeNull();

    useManagedSkillsStore.getState().clearCloudCache();
    expect(useManagedSkillsStore.getState()).toMatchObject({
      cloudCache: [],
      lastCloudSyncAt: null,
    });
  });

  it("applies conversation overrides on top of the enabled flag", () => {
    const enabledId = addSkill("Enabled");
    const disabledId = addSkill("Disabled", { enabled: false });

    useManagedSkillsStore
      .getState()
      .setConversationSkill("conversation-1", disabledId, true);
    useManagedSkillsStore
      .getState()
      .setConversationSkill("conversation-1", enabledId, false);

    const state = useManagedSkillsStore.getState();
    expect(
      activeManagedSkillsForConversation(state, "conversation-1").map(
        (skill) => skill.id,
      ),
    ).toEqual([disabledId]);

    useManagedSkillsStore
      .getState()
      .clearConversationOverrides("conversation-1");
    expect(
      activeManagedSkillsForConversation(
        useManagedSkillsStore.getState(),
        "conversation-1",
      ).map((skill) => skill.id),
    ).toEqual([enabledId]);
  });

  it("drops a conversation override once it matches the global flag", () => {
    const id = addSkill("Enabled");

    useManagedSkillsStore
      .getState()
      .setConversationSkill("conversation-1", id, false);
    expect(
      useManagedSkillsStore.getState().conversationOverrides["conversation-1"],
    ).toEqual({ enabled: [], disabled: [id] });

    useManagedSkillsStore
      .getState()
      .setConversationSkill("conversation-1", id, true);
    expect(
      useManagedSkillsStore.getState().conversationOverrides["conversation-1"],
    ).toBeUndefined();
  });

  it("sanitizes malformed backup metadata instead of storing it", () => {
    const backup = {
      version: 1,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        {
          name: "Imported",
          description: "From a backup",
          instructions: "Follow the steps.",
          triggers: "not-an-array",
          usageLog: [{ broken: true }],
          usageCount: -3,
        },
      ],
    } as unknown as ManagedSkillBackup;

    const result = useManagedSkillsStore
      .getState()
      .importBackup(backup, "replace");

    expect(result).toMatchObject({ imported: 1, errors: [] });
    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      name: "Imported",
      triggers: [],
      usageLog: [],
      usageCount: 0,
    });
  });

  it("imports a backup in merge mode without duplicating existing skills", () => {
    addSkill("Review");
    const backup = useManagedSkillsStore.getState().exportBackup();
    const store = useManagedSkillsStore.getState();

    expect(store.importBackup(backup, "merge")).toMatchObject({
      imported: 0,
      skipped: 1,
    });

    store.bulkDelete(useManagedSkillsStore.getState().skills.map((s) => s.id));
    expect(useManagedSkillsStore.getState().skills).toEqual([]);

    expect(
      useManagedSkillsStore.getState().importBackup(backup, "merge"),
    ).toMatchObject({ imported: 1, skipped: 0 });
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
  });

  it("rejects malformed backup entries and deduplicates repeated names", () => {
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        null,
        { name: "Review", instructions: "Review the diff." },
        { name: "Review", instructions: "Review again." },
      ],
    } as unknown as ManagedSkillBackup;

    const result = useManagedSkillsStore
      .getState()
      .importBackup(backup, "merge");

    expect(result).toMatchObject({
      imported: 1,
      skipped: 1,
      errors: ["unknown"],
    });
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
  });

  it("ignores an attempted id change when updating a skill", () => {
    const id = addSkill("Review");

    useManagedSkillsStore.getState().updateSkill(id, {
      id: "different-id",
      description: "Updated",
    });

    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      id,
      description: "Updated",
    });
  });

  it("replaces all skills when importing in replace mode", () => {
    addSkill("Old");
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        {
          ...useManagedSkillsStore.getState().skills[0],
          id: "new-id",
          name: "New",
          slug: "new",
        },
      ],
    };

    expect(
      useManagedSkillsStore.getState().importBackup(backup, "replace"),
    ).toMatchObject({ imported: 1, replaced: 1 });
    expect(useManagedSkillsStore.getState().skills.map((s) => s.name)).toEqual([
      "New",
    ]);
  });

  it("clears a pending update badge when the skill is edited", () => {
    const id = addSkill("Review");
    useManagedSkillsStore.getState().setUpdateAvailable(id, "2.0.0");

    useManagedSkillsStore
      .getState()
      .updateSkill(id, { description: "Updated" });

    expect(
      useManagedSkillsStore.getState().skills[0].updateAvailableVersion,
    ).toBeNull();
  });

  it("reassigns a colliding caller-supplied skill id", () => {
    const firstId = addSkill("First");
    const secondId = addSkill("Second", { id: firstId });

    expect(secondId).not.toBe(firstId);
    expect(
      new Set(useManagedSkillsStore.getState().skills.map((skill) => skill.id))
        .size,
    ).toBe(2);
  });

  it("assigns unique ids when replacing with entries that share an id", () => {
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        { id: "shared", name: "One", instructions: "Use one." },
        { id: "shared", name: "Two", instructions: "Use two." },
      ],
    } as unknown as ManagedSkillBackup;

    expect(
      useManagedSkillsStore.getState().importBackup(backup, "replace"),
    ).toMatchObject({ imported: 2, skipped: 0 });

    const ids = useManagedSkillsStore
      .getState()
      .skills.map((skill) => skill.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("prunes conversation references when a skill is deleted", () => {
    const id = addSkill("Review");
    useManagedSkillsStore
      .getState()
      .setConversationSkill("conversation-1", id, false);
    useManagedSkillsStore
      .getState()
      .recordUsage([id], "conversation-1", "Review the diff");
    useManagedSkillsStore.getState().setDraft({
      id,
      name: "Review",
      description: "",
      version: "1.0.0",
      triggersText: "",
      instructions: "Review the diff.",
      updatedAt: new Date().toISOString(),
    });

    useManagedSkillsStore.getState().deleteSkill(id);

    expect(useManagedSkillsStore.getState()).toMatchObject({
      skills: [],
      conversationOverrides: {},
      lastRunByConversation: {},
      draft: null,
    });
  });

  it("prunes conversation references to skills removed by a replace import", () => {
    const oldId = addSkill("Old");
    useManagedSkillsStore
      .getState()
      .setConversationSkill("conversation-1", oldId, false);
    useManagedSkillsStore
      .getState()
      .recordUsage([oldId], "conversation-1", "Use the old skill");
    useManagedSkillsStore.getState().setDraft({
      id: oldId,
      name: "Old",
      description: "",
      version: "1.0.0",
      triggersText: "",
      instructions: "Use Old.",
      updatedAt: new Date().toISOString(),
    });
    const base = useManagedSkillsStore.getState().skills[0];
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        {
          ...base,
          id: "new-id",
          name: "New",
          slug: "new",
        },
      ],
    };

    useManagedSkillsStore.getState().importBackup(backup, "replace");

    expect(useManagedSkillsStore.getState()).toMatchObject({
      conversationOverrides: {},
      lastRunByConversation: {},
      draft: null,
    });
  });

  it("does not wipe existing skills when a replace import has no valid entries", () => {
    addSkill("Keep me");
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [{ name: "", instructions: "" }],
    };

    const result = useManagedSkillsStore
      .getState()
      .importBackup(backup as unknown as ManagedSkillBackup, "replace");

    expect(result.imported).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(useManagedSkillsStore.getState().skills.map((s) => s.name)).toEqual([
      "Keep me",
    ]);
  });

  it("skips malformed entries without aborting the import", () => {
    addSkill("Keep me");
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [{ name: "Missing instructions" }],
    };

    const result = useManagedSkillsStore
      .getState()
      .importBackup(backup as unknown as ManagedSkillBackup, "replace");

    expect(result.imported).toBe(0);
    expect(result.errors).toEqual(["Missing instructions"]);
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
  });

  it("reassigns imported ids that collide with existing skills", () => {
    const existingId = addSkill("Existing");
    const base = useManagedSkillsStore.getState().skills[0];
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        {
          ...base,
          id: existingId,
          name: "Imported",
          slug: "imported",
        },
      ],
    };

    expect(
      useManagedSkillsStore.getState().importBackup(backup, "merge"),
    ).toMatchObject({ imported: 1, skipped: 0 });
    const skills = useManagedSkillsStore.getState().skills;
    expect(skills).toHaveLength(2);
    expect(new Set(skills.map((skill) => skill.id)).size).toBe(2);
    expect(skills.find((skill) => skill.name === "Imported")?.id).not.toBe(
      existingId,
    );
  });

  it("does not wipe existing skills when replacing with an empty backup", () => {
    addSkill("Keep me");

    const result = useManagedSkillsStore
      .getState()
      .importBackup(
        { version: 1, exportedAt: new Date().toISOString(), skills: [] },
        "replace",
      );

    expect(result.imported).toBe(0);
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
  });

  it("deduplicates repeated names in a replace import", () => {
    addSkill("Old");
    const base = useManagedSkillsStore.getState().skills[0];
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        { ...base, id: "a", name: "Same", slug: "same" },
        { ...base, id: "b", name: "Same", slug: "same" },
      ],
    };

    expect(
      useManagedSkillsStore.getState().importBackup(backup, "replace"),
    ).toMatchObject({ imported: 1, skipped: 1, replaced: 1 });
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
  });

  it("normalizes unknown imported kind and source values", () => {
    addSkill("Seed");
    const base = useManagedSkillsStore.getState().skills[0];
    const backup = {
      version: 1 as const,
      exportedAt: "2026-01-01T00:00:00.000Z",
      skills: [
        {
          ...base,
          id: "imported",
          name: "Imported",
          slug: "imported",
          kind: "bogus",
          source: "bogus",
        },
      ],
    };

    useManagedSkillsStore
      .getState()
      .importBackup(backup as unknown as ManagedSkillBackup, "replace");

    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      kind: "local",
      source: "manual",
    });
  });
});
