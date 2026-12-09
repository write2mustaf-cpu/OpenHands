import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "test-utils";
import { ManagedSkillsIndicator } from "#/components/features/managed-skills/managed-skills-indicator";
import {
  resetManagedSkillsStoreForTests,
  useManagedSkillsStore,
} from "#/stores/managed-skills-store";
import { createManagedSkillFromInput } from "#/utils/managed-skills";

function skill(name: string, enabled: boolean) {
  return {
    ...createManagedSkillFromInput(
      { name, instructions: `Use ${name}.` },
      `id-${name}`,
      "2026-01-01T00:00:00.000Z",
    ),
    enabled,
  };
}

beforeEach(() => {
  resetManagedSkillsStoreForTests();
});

describe("ManagedSkillsIndicator", () => {
  it("lists the enabled skills for the conversation", () => {
    useManagedSkillsStore.setState({
      skills: [skill("Review", true), skill("Deploy", false)],
    });

    renderWithProviders(<ManagedSkillsIndicator conversationId={null} />);

    expect(screen.getByTestId("managed-skills-indicator")).toHaveTextContent(
      "Review",
    );
    expect(screen.queryByText("Deploy")).not.toBeInTheDocument();
  });

  it("renders nothing when no skill is active", () => {
    useManagedSkillsStore.setState({ skills: [skill("Review", false)] });

    renderWithProviders(<ManagedSkillsIndicator conversationId={null} />);

    expect(
      screen.queryByTestId("managed-skills-indicator"),
    ).not.toBeInTheDocument();
  });
});
