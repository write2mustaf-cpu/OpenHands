import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ManagedSkillDetailModal } from "#/components/features/managed-skills/managed-skill-detail-modal";
import { createManagedSkillFromInput } from "#/utils/managed-skills";
import type { ManagedSkillView } from "#/hooks/use-managed-skills";

function makeSkill(
  overrides: Partial<ManagedSkillView> = {},
): ManagedSkillView {
  return {
    ...createManagedSkillFromInput(
      {
        name: "Review",
        description: "Review changes",
        instructions: "Review the diff.",
        triggers: ["review"],
      },
      "skill-1",
      "2026-01-01T00:00:00.000Z",
    ),
    origin: "managed",
    readOnly: false,
    canEdit: true,
    canDelete: true,
    canToggle: true,
    suggested: false,
    ...overrides,
  };
}

function renderDetail(
  skill: ManagedSkillView,
  overrides: Partial<React.ComponentProps<typeof ManagedSkillDetailModal>> = {},
) {
  const props = {
    skill,
    onClose: vi.fn(),
    onEdit: vi.fn(),
    onDuplicate: vi.fn(),
    onExport: vi.fn(),
    onShare: vi.fn(),
    onDelete: vi.fn(),
    onToggle: vi.fn(),
    onRefresh: vi.fn(),
    onApplyUpdate: vi.fn(),
    onResolveConflict: vi.fn(),
    ...overrides,
  };
  renderWithProviders(<ManagedSkillDetailModal {...props} />);
  return props;
}

describe("ManagedSkillDetailModal", () => {
  it("shows the update banner and applies the update", async () => {
    const user = userEvent.setup();
    const props = renderDetail(makeSkill({ updateAvailableVersion: "2.0.0" }));

    expect(
      screen.getByText("SETTINGS$SKILLS_MANAGER_UPDATE_AVAILABLE"),
    ).toBeInTheDocument();
    expect(screen.getByText("v2.0.0")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_APPLY_UPDATE",
      }),
    );

    expect(props.onApplyUpdate).toHaveBeenCalledOnce();
  });

  it("keeps the apply action disabled while an update is in flight", async () => {
    const user = userEvent.setup();
    let resolveUpdate: () => void = () => {};
    const onApplyUpdate = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    renderDetail(makeSkill({ updateAvailableVersion: "2.0.0" }), {
      onApplyUpdate,
    });

    const button = screen.getByRole("button", {
      name: "SETTINGS$SKILLS_MANAGER_APPLY_UPDATE",
    });
    await user.click(button);

    expect(button).toBeDisabled();
    await user.click(button);
    expect(onApplyUpdate).toHaveBeenCalledOnce();

    resolveUpdate();
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it("offers local and cloud conflict resolution", async () => {
    const user = userEvent.setup();
    const props = renderDetail(
      makeSkill({
        conflict: {
          remoteName: "Review",
          remoteVersion: "3.0.0",
          remoteUpdatedAt: null,
          detectedAt: "2026-01-02T00:00:00.000Z",
        },
      }),
    );

    await user.click(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_USE_CLOUD",
      }),
    );

    expect(props.onResolveConflict).toHaveBeenCalledWith("cloud");
  });
});
