import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ManagedSkillInstallModal } from "#/components/features/managed-skills/managed-skill-install-modal";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import { isLocalManagedSkillsBackend } from "#/api/managed-skills-service";

vi.mock("#/api/managed-skills-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/api/managed-skills-service")>()),
  isLocalManagedSkillsBackend: vi.fn(() => false),
}));

const initialState = {
  skills: [],
  revision: 0,
  conversationOverrides: {},
  lastRunByConversation: {},
  lastCloudSyncAt: null,
  cloudCache: [],
  draft: null,
};

const SKILL_MARKDOWN = `---
name: Review
description: Review the current changes
version: 1.2.0
triggers: ["review", "diff"]
---
Review the diff and report blocking issues.`;

describe("ManagedSkillInstallModal", () => {
  beforeEach(() => {
    useManagedSkillsStore.setState(initialState);
    vi.mocked(isLocalManagedSkillsBackend).mockReturnValue(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("previews and installs a skill from a GitHub markdown URL", async () => {
    const user = userEvent.setup();
    const onInstalled = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(SKILL_MARKDOWN, {
          status: 200,
          headers: { "content-type": "text/plain" },
        }),
      ),
    );

    renderWithProviders(
      <ManagedSkillInstallModal onClose={vi.fn()} onInstalled={onInstalled} />,
    );

    await user.type(
      screen.getByTestId("managed-skill-install-url"),
      "https://raw.githubusercontent.com/owner/repo/main/skills/review/SKILL.md",
    );
    await user.click(screen.getByTestId("managed-skill-install-fetch"));

    const preview = await screen.findByTestId("managed-skill-install-preview");
    expect(preview).toHaveTextContent("Review");
    expect(preview).toHaveTextContent("Review the current changes");
    expect(preview).toHaveTextContent(
      "Review the diff and report blocking issues.",
    );

    await user.click(
      screen.getByRole("checkbox", {
        name: "SETTINGS$SKILLS_MANAGER_INSTALL_TRUST",
      }),
    );
    await user.click(screen.getByTestId("managed-skill-install-submit"));

    await waitFor(() => expect(onInstalled).toHaveBeenCalledOnce());
    expect(useManagedSkillsStore.getState().skills).toHaveLength(1);
    expect(useManagedSkillsStore.getState().skills[0]).toMatchObject({
      name: "Review",
      description: "Review the current changes",
      version: "1.2.0",
      triggers: ["review", "diff"],
      source: "github",
      sourceUrl:
        "https://raw.githubusercontent.com/owner/repo/main/skills/review/SKILL.md",
      enabled: true,
    });
  });

  it("installs the selected candidate using its own repository path", async () => {
    const user = userEvent.setup();
    const onInstalled = vi.fn();
    vi.mocked(isLocalManagedSkillsBackend).mockReturnValue(true);
    const installSpy = vi
      .spyOn(await import("#/api/managed-skills-service"), "installNativeSkill")
      .mockResolvedValue({
        name: "Review",
        version: "1.2.0",
        description: "Review the current changes",
        enabled: true,
        source: "github:owner/repo",
        installedAt: "2026-01-01T00:00:00.000Z",
        installPath: "/tmp/review",
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("missing", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            tree: [{ path: "skills/review/SKILL.md", type: "blob" }],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(SKILL_MARKDOWN, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(
      <ManagedSkillInstallModal onClose={vi.fn()} onInstalled={onInstalled} />,
    );

    await user.type(
      screen.getByTestId("managed-skill-install-url"),
      "https://github.com/owner/repo/tree/main/skills",
    );
    await user.click(screen.getByTestId("managed-skill-install-fetch"));
    await screen.findByText("SETTINGS$SKILLS_MANAGER_INSTALL_CHOOSE_CANDIDATE");
    await user.click(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_INSTALL_USE_CANDIDATE",
      }),
    );
    await screen.findByTestId("managed-skill-install-preview");
    await user.click(
      screen.getByRole("checkbox", {
        name: "SETTINGS$SKILLS_MANAGER_INSTALL_TRUST",
      }),
    );
    await user.click(screen.getByTestId("managed-skill-install-submit"));

    await waitFor(() => expect(onInstalled).toHaveBeenCalledOnce());
    expect(installSpy).toHaveBeenCalledWith({
      source: "github:owner/repo",
      ref: "main",
      repo_path: "skills/review",
      force: false,
    });
  });

  it("locks the form while a GitHub preview is loading", async () => {
    const user = userEvent.setup();
    let resolveFetch: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );

    renderWithProviders(
      <ManagedSkillInstallModal onClose={vi.fn()} onInstalled={vi.fn()} />,
    );

    await user.type(
      screen.getByTestId("managed-skill-install-url"),
      "https://raw.githubusercontent.com/owner/repo/main/SKILL.md",
    );
    await user.click(screen.getByTestId("managed-skill-install-fetch"));

    expect(screen.getByTestId("managed-skill-install-fetch")).toBeDisabled();
    expect(screen.getByTestId("managed-skill-install-url")).toBeDisabled();
    expect(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_INSTALL_FILE",
      }),
    ).toBeDisabled();

    resolveFetch(new Response(SKILL_MARKDOWN, { status: 200 }));
    await screen.findByTestId("managed-skill-install-preview");

    expect(
      screen.getByRole("button", {
        name: "SETTINGS$SKILLS_MANAGER_INSTALL_FILE",
      }),
    ).not.toBeDisabled();
  });

  it("shows an error for a non-GitHub URL", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ManagedSkillInstallModal onClose={vi.fn()} onInstalled={vi.fn()} />,
    );

    await user.type(
      screen.getByTestId("managed-skill-install-url"),
      "https://example.com/SKILL.md",
    );
    await user.click(screen.getByTestId("managed-skill-install-fetch"));

    expect(screen.getByTestId("managed-skill-install-error")).toHaveTextContent(
      "SETTINGS$MCP_ERROR_URL_INVALID",
    );
  });
});
