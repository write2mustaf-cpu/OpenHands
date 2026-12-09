import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { AutoSkillsPanel } from "#/components/features/managed-skills/auto-skills-panel";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import { DEFAULT_MANAGED_SKILL_AUTO_CONFIG } from "#/types/managed-skill";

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

describe("AutoSkillsPanel", () => {
  beforeEach(() => {
    useManagedSkillsStore.setState(initialState);
  });

  it("toggles the engine and opens the builder from the panel", async () => {
    const user = userEvent.setup();
    const onBuild = vi.fn();
    renderWithProviders(<AutoSkillsPanel onBuild={onBuild} />);

    await user.click(screen.getByTestId("managed-skills-auto-build"));
    expect(onBuild).toHaveBeenCalledOnce();

    await user.click(
      screen.getByRole("switch", {
        name: "SETTINGS$SKILLS_AUTO_ENABLE",
      }),
    );
    expect(useManagedSkillsStore.getState().autoConfig.enabled).toBe(false);
  });
});
