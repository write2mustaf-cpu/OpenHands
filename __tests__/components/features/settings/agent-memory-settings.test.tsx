import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { AgentMemorySettings } from "#/components/features/settings/agent-memory/agent-memory-settings";
import {
  resetAgentMemoryStoreForTests,
  useAgentMemoryStore,
} from "#/stores/agent-memory-store";

beforeEach(() => {
  window.localStorage.clear();
  resetAgentMemoryStoreForTests();
});

describe("Agent Memory settings", () => {
  it("creates a memory from the editor", async () => {
    const user = userEvent.setup();
    render(<AgentMemorySettings />);

    expect(screen.getByTestId("agent-memory-settings")).toBeInTheDocument();
    expect(screen.getByText("AGENT_MEMORY$EMPTY_TITLE")).toBeInTheDocument();

    await user.click(screen.getByTestId("agent-memory-new"));
    await user.type(
      screen.getByTestId("agent-memory-title-input"),
      "Package manager",
    );
    await user.type(
      screen.getByTestId("agent-memory-content-input"),
      "Always use pnpm.",
    );
    await user.click(screen.getByTestId("agent-memory-save"));

    const memories = useAgentMemoryStore.getState().memories;
    expect(memories).toHaveLength(1);
    expect(memories[0]).toMatchObject({
      title: "Package manager",
      content: "Always use pnpm.",
      category: "permanent",
      enabled: true,
    });
    expect(
      screen.getByTestId(`agent-memory-card-${memories[0].id}`),
    ).toBeInTheDocument();
  });

  it("filters memories with the Arabic-aware search helper", async () => {
    const user = userEvent.setup();
    useAgentMemoryStore.getState().addMemory({
      title: "مشروع الواجهة",
      content: "استخدم React دائماً.",
      category: "project",
    });
    render(<AgentMemorySettings />);

    const search = screen.getByRole("searchbox");
    await user.type(search, "مشروع");
    expect(
      screen.getByTestId(
        `agent-memory-card-${useAgentMemoryStore.getState().memories[0].id}`,
      ),
    ).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "لا-يوجد");
    expect(screen.getByText("AGENT_MEMORY$EMPTY_SEARCH")).toBeInTheDocument();
  });

  it("deletes a memory after confirmation", async () => {
    const user = userEvent.setup();
    const id = useAgentMemoryStore.getState().addMemory({
      title: "Temporary",
      content: "Remove me.",
    });
    render(<AgentMemorySettings />);

    const card = screen.getByTestId(`agent-memory-card-${id}`);
    await user.click(
      within(card).getByRole("button", { name: "BUTTON$DELETE" }),
    );
    await user.click(screen.getByTestId("agent-memory-confirm-delete"));

    expect(useAgentMemoryStore.getState().memories).toHaveLength(0);
  });

  it("previews the exact memory context that will be sent", async () => {
    const user = userEvent.setup();
    useAgentMemoryStore.getState().addMemory({
      title: "Preview rule",
      content: "Always preview before sending.",
      category: "permanent",
    });
    render(<AgentMemorySettings />);

    await user.click(screen.getByTestId("agent-memory-preview-toggle"));

    const preview = screen.getByTestId("agent-memory-preview-text");
    expect(preview).toHaveTextContent('<AGENT_MEMORY_CONTEXT revision="1">');
    expect(preview).toHaveTextContent(
      "Preview rule: Always preview before sending.",
    );
    expect(preview).toHaveTextContent("</AGENT_MEMORY_CONTEXT>");
  });

  it("shows an empty preview when memory is disabled", async () => {
    const user = userEvent.setup();
    useAgentMemoryStore.getState().addMemory({
      title: "Disabled rule",
      content: "Should not be sent.",
    });
    useAgentMemoryStore.getState().setEnabled(false);
    render(<AgentMemorySettings />);

    await user.click(screen.getByTestId("agent-memory-preview-toggle"));

    expect(screen.getByTestId("agent-memory-preview-text")).toHaveTextContent(
      "AGENT_MEMORY$PREVIEW_EMPTY",
    );
  });

  it("accepts an agent suggestion from the review section", async () => {
    const user = userEvent.setup();
    useAgentMemoryStore.setState({
      suggestions: [
        {
          key: "suggestion-1",
          title: "Use tabs",
          description: "",
          content: "Indent with tabs.",
          category: "preference",
          scope: "",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    render(<AgentMemorySettings />);

    expect(
      screen.getByText("AGENT_MEMORY$SUGGESTIONS_TITLE"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "AGENT_MEMORY$ACCEPT_SUGGESTION" }),
    );

    expect(useAgentMemoryStore.getState().memories).toHaveLength(1);
    expect(useAgentMemoryStore.getState().suggestions).toHaveLength(0);
  });
});
