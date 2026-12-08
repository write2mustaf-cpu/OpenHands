import { describe, expect, it } from "vitest";

import { buildWorkspaceAiPrompt } from "#/utils/workspace-ai-prompts";

describe("buildWorkspaceAiPrompt", () => {
  it("adds evidence, staged execution, and verification rules to project work", () => {
    const prompt = buildWorkspaceAiPrompt({
      mode: "project",
      instruction: "Improve the chat rendering performance.",
      paths: ["src/components/chat.tsx", "src/hooks/use-chat.ts"],
      workingDir: "/workspace/project",
    });

    expect(prompt).toContain("Never invent file paths");
    expect(prompt).toContain("Work in stages");
    expect(prompt).toContain(
      "run the most relevant typecheck, tests, and build",
    );
    expect(prompt).toContain("Workspace: `/workspace/project`");
    expect(prompt).toContain("`src/components/chat.tsx`");
    expect(prompt).toContain("`src/hooks/use-chat.ts`");
    expect(prompt).toContain(
      "Request:\nImprove the chat rendering performance.",
    );
  });

  it("includes a bounded workspace file map for project work", () => {
    const workspacePaths = Array.from(
      { length: 205 },
      (_, index) => `src/file-${index}.ts`,
    );
    const prompt = buildWorkspaceAiPrompt({
      mode: "project",
      instruction: "Map the workspace first.",
      workspacePaths,
    });

    expect(prompt).toContain("Workspace files (205 total)");
    expect(prompt).toContain("`src/file-0.ts`");
    expect(prompt).toContain("`src/file-199.ts`");
    expect(prompt).not.toContain("`src/file-200.ts`");
    expect(prompt).toContain("5 more; inspect the workspace for the rest");
  });

  it("keeps explain prompts read-only and requires evidence for claims", () => {
    const prompt = buildWorkspaceAiPrompt({
      mode: "explain",
      instruction: "Focus on the data flow.",
      path: "src/components/chat.tsx",
    });

    expect(prompt).toContain("do not edit any files");
    expect(prompt).toContain("Cite file paths and line numbers");
    expect(prompt).toContain("say so instead of guessing");
    expect(prompt).toContain("Focus:\nFocus on the data flow.");
  });

  it("keeps review prompts read-only, evidence-based, and severity-ranked", () => {
    const prompt = buildWorkspaceAiPrompt({
      mode: "review",
      instruction: "Focus on race conditions.",
      path: "src/hooks/use-chat.ts",
      paths: ["src/hooks/use-chat.ts"],
      workspacePaths: ["src/hooks/use-chat.ts", "src/hooks/chat.test.ts"],
    });

    expect(prompt).toContain("do not edit any files");
    expect(prompt).toContain("Workspace files (2 total)");
    expect(prompt).toContain("`src/hooks/chat.test.ts`");
    expect(prompt).toContain("Cite file paths and line numbers");
    expect(prompt).toContain("Rank findings by severity");
    expect(prompt).toContain("Focus on race conditions.");
  });

  it("limits single-file work to that file and asks before crossing scope", () => {
    const prompt = buildWorkspaceAiPrompt({
      mode: "file",
      instruction: "Fix the race condition.",
      path: "src/hooks/use-chat.ts",
    });

    expect(prompt).toContain("exactly one file");
    expect(prompt).toContain("`src/hooks/use-chat.ts`");
    expect(prompt).toContain("stop and ask the user for permission");
    expect(prompt).toContain("summarize what changed and how you verified it");
  });

  it("passes the exact selected lines and code to selection prompts", () => {
    const prompt = buildWorkspaceAiPrompt({
      mode: "selection",
      instruction: "Simplify this branch.",
      path: "src/hooks/use-chat.ts",
      selection: {
        text: "if (value) {\n  return value;\n}",
        startLine: 12,
        endLine: 14,
      },
    });

    expect(prompt).toContain("lines 12-14");
    expect(prompt).toContain("if (value) {");
    expect(prompt).toContain("Change only the selected region");
    expect(prompt).toContain("Request:\nSimplify this branch.");
  });

  it("lists the allowed file set for multi-file work", () => {
    const prompt = buildWorkspaceAiPrompt({
      mode: "files",
      instruction: "Update both call sites.",
      paths: ["src/a.ts", "src/b.ts"],
    });

    expect(prompt).toContain("Only modify the files listed above");
    expect(prompt).toContain("- `src/a.ts`");
    expect(prompt).toContain("- `src/b.ts`");
    expect(prompt).toContain("stop and ask the user for permission");
  });
});
