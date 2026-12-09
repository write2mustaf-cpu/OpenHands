import { describe, expect, it } from "vitest";
import {
  buildPreviewAgentContext,
  previewStreamUrl,
  resolvePreviewProjectDir,
} from "#/utils/preview";

describe("preview project resolution", () => {
  it("keeps an absolute working directory", () => {
    expect(
      resolvePreviewProjectDir({ workingDir: "/workspace/project/app" }),
    ).toBe("/workspace/project/app");
  });

  it("resolves a relative working directory the same way file APIs do", () => {
    expect(resolvePreviewProjectDir({ workingDir: "workspace/project" })).toBe(
      "/workspace/project",
    );
  });

  it("uses the selected repository when the conversation has no working dir", () => {
    expect(
      resolvePreviewProjectDir({ selectedRepository: "owner/repo" }),
    ).toBe("/workspace/project/repo");
  });

  it("uses selected_workspace when the conversation has no working dir", () => {
    expect(resolvePreviewProjectDir({ selectedWorkspace: "/srv/demo" })).toBe(
      "/srv/demo",
    );
  });

  it("returns null when there is no workspace", () => {
    expect(resolvePreviewProjectDir({})).toBeNull();
  });
});

describe("preview stream URL", () => {
  it("uses the current origin for the mounted preview service", () => {
    expect(previewStreamUrl("conversation-1")).toBe(
      "ws://localhost:3000/preview/sessions/conversation-1/stream",
    );
  });
});

describe("preview agent context", () => {
  it("tells the agent how to start and inspect the live session", () => {
    const context = buildPreviewAgentContext({
      conversationId: "conversation-1",
      projectDir: "/workspace/project/app",
      serviceUrl: "http://127.0.0.1:41730/preview",
    });

    expect(context).toContain(
      'Start: POST http://127.0.0.1:41730/preview/sessions with {"conversationId":"conversation-1","projectDir":"/workspace/project/app"}',
    );
    expect(context).toContain(
      "State: GET http://127.0.0.1:41730/preview/sessions/conversation-1",
    );
    expect(context).toContain(
      "Screenshot: GET http://127.0.0.1:41730/preview/sessions/conversation-1/screenshot",
    );
  });

  it("omits the start command when the project path is unknown", () => {
    const context = buildPreviewAgentContext({
      conversationId: "conversation-1",
      serviceUrl: "/preview",
    });

    expect(context).not.toContain("Start: POST");
    expect(context).toContain("State: GET /preview/sessions/conversation-1");
  });
});
