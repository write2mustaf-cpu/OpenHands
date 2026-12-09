import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ManagedSkillsImportModal } from "#/components/features/managed-skills/managed-skills-import-modal";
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

describe("ManagedSkillsImportModal", () => {
  beforeEach(() => {
    useManagedSkillsStore.setState(initialState);
  });

  it("imports a valid backup file and reports the result", async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();
    useManagedSkillsStore.getState().addSkill({
      name: "Review",
      description: "Review changes",
      instructions: "Review the diff.",
      triggers: ["review"],
    });
    const backup = useManagedSkillsStore.getState().exportBackup();

    renderWithProviders(
      <ManagedSkillsImportModal onClose={vi.fn()} onImported={onImported} />,
    );

    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await user.upload(
      fileInput!,
      new File([JSON.stringify(backup)], "skills-backup.json", {
        type: "application/json",
      }),
    );

    expect(
      await screen.findByText("SETTINGS$SKILLS_RESULT_COUNT"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_IMPORT",
      }),
    );

    expect(onImported).toHaveBeenCalledWith({
      imported: 0,
      skipped: 1,
      replaced: 0,
      errors: [],
    });
  });

  it("clears a previously loaded backup when the next file is invalid", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ManagedSkillsImportModal onClose={vi.fn()} onImported={vi.fn()} />,
    );

    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    await user.upload(
      fileInput!,
      new File([JSON.stringify({ version: 1, skills: [] })], "valid.json", {
        type: "application/json",
      }),
    );
    expect(
      await screen.findByText("SETTINGS$SKILLS_RESULT_COUNT"),
    ).toBeInTheDocument();

    await user.upload(
      fileInput!,
      new File([JSON.stringify({ skills: "nope" })], "bad.json", {
        type: "application/json",
      }),
    );

    expect(
      await screen.findByText("SETTINGS$SKILLS_MANAGER_IMPORT_INVALID"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_IMPORT",
      }),
    ).toBeDisabled();
  });

  it("rejects a file that is not a skills backup", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ManagedSkillsImportModal onClose={vi.fn()} onImported={vi.fn()} />,
    );

    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    await user.upload(
      fileInput!,
      new File([JSON.stringify({ skills: "nope" })], "bad.json", {
        type: "application/json",
      }),
    );

    expect(
      await screen.findByText("SETTINGS$SKILLS_MANAGER_IMPORT_INVALID"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_IMPORT",
      }),
    ).toBeDisabled();
  });
});
