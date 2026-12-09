import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ConversationManagedSkillsSection } from "#/components/features/conversation-panel/conversation-managed-skills-section";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";

const initialState = {
  skills: [],
  revision: 0,
  conversationOverrides: {},
  lastRunByConversation: {},
  lastCloudSyncAt: null,
  cloudCache: [],
  draft: null,
};

function seedSkills() {
  const store = useManagedSkillsStore.getState();
  store.addSkill({
    name: "Review",
    description: "Review the current changes",
    instructions: "Review the diff.",
    triggers: ["review"],
  });
  store.addSkill({
    name: "Deploy",
    description: "Deploy the service",
    instructions: "Deploy it.",
    triggers: ["deploy"],
    enabled: false,
  });
}

describe("ConversationManagedSkillsSection", () => {
  beforeEach(() => {
    useManagedSkillsStore.setState(initialState);
  });

  it("renders nothing when the workspace has no managed skills", () => {
    renderWithProviders(<ConversationManagedSkillsSection onClose={vi.fn()} />);
    expect(
      screen.queryByTestId("conversation-managed-skills-section"),
    ).not.toBeInTheDocument();
  });

  it("lists managed skills and toggles them for this conversation only", async () => {
    const user = userEvent.setup();
    seedSkills();
    const [deploy, review] = useManagedSkillsStore.getState().skills;

    renderWithProviders(<ConversationManagedSkillsSection onClose={vi.fn()} />);

    const section = screen.getByTestId("conversation-managed-skills-section");
    expect(
      within(section).getByText(
        "SETTINGS$SKILLS_MANAGER_ACTIVE_IN_CONVERSATION",
      ),
    ).toBeInTheDocument();
    expect(within(section).getByText("Review")).toBeInTheDocument();
    expect(within(section).getByText("Deploy")).toBeInTheDocument();

    const reviewSwitch = within(
      screen.getByTestId(`conversation-managed-skill-${review.id}`),
    ).getByRole("switch");
    const deploySwitch = within(
      screen.getByTestId(`conversation-managed-skill-${deploy.id}`),
    ).getByRole("switch");
    expect(reviewSwitch).toHaveAttribute("aria-checked", "true");
    expect(deploySwitch).toHaveAttribute("aria-checked", "false");

    await user.click(deploySwitch);

    expect(
      useManagedSkillsStore.getState().conversationOverrides[
        "test-conversation-id"
      ],
    ).toEqual({ enabled: [deploy.id], disabled: [] });
    expect(
      within(
        screen.getByTestId(`conversation-managed-skill-${deploy.id}`),
      ).getByText("SETTINGS$SKILLS_MANAGER_THIS_CONVERSATION"),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByTestId(`conversation-managed-skill-${review.id}`),
      ).queryByText("SETTINGS$SKILLS_MANAGER_THIS_CONVERSATION"),
    ).not.toBeInTheDocument();
  });

  it("opens the full manager from the section header", async () => {
    const user = userEvent.setup();
    seedSkills();
    const onClose = vi.fn();
    const navigate = vi.fn();

    renderWithProviders(
      <ConversationManagedSkillsSection onClose={onClose} />,
      { navigation: { navigate } },
    );

    await user.click(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_OPEN_MANAGER",
      }),
    );

    expect(onClose).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/skills?view=manager");
  });
});
