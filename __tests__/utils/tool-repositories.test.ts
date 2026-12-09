import { describe, expect, it } from "vitest";
import {
  buildToolRepositoriesSystemContext,
  buildToolRepositoryTags,
  createToolRepositorySpec,
  isDuplicateToolRepository,
  parseToolRepositoryInput,
  parseToolRepositoryTags,
} from "#/utils/tool-repositories";
import {
  buildToolRepositorySetupScript,
  parseToolRepositorySetupOutput,
} from "#/api/tool-repositories-service";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

const repo = (
  overrides: Partial<ToolRepositorySpec> = {},
): ToolRepositorySpec => ({
  id: "tool-1",
  url: "https://github.com/acme/tools",
  fullName: "acme/tools",
  provider: "github",
  ref: "main",
  refType: "branch",
  localPath: "~/.openhands/tool-repos/acme-tools",
  validation: "ready",
  setupStatus: "idle",
  ...overrides,
});

describe("tool repository input", () => {
  it("parses HTTPS and SSH clone URLs", () => {
    expect(
      parseToolRepositoryInput("https://github.com/acme/tools.git"),
    ).toMatchObject({
      fullName: "acme/tools",
      provider: "github",
    });
    expect(
      parseToolRepositoryInput("git@gitlab.com:acme/tools.git"),
    ).toMatchObject({
      fullName: "acme/tools",
      provider: "gitlab",
    });
  });

  it("normalizes owner/repo shorthand to a GitHub URL", () => {
    expect(parseToolRepositoryInput("acme/tools")).toMatchObject({
      url: "https://github.com/acme/tools",
      fullName: "acme/tools",
      provider: "github",
    });
  });

  it("reports invalid and unsupported hosts", () => {
    expect(parseToolRepositoryInput("not a url")?.error).toBe("invalid_url");
    expect(
      parseToolRepositoryInput("https://git.example.com/acme/tools")?.error,
    ).toBe("unsupported_host");
  });

  it("rejects the same repository twice", () => {
    const first = createToolRepositorySpec(
      "https://github.com/acme/tools",
      "main",
      [],
      "tool-1",
    );
    const duplicate = createToolRepositorySpec(
      "git@github.com:acme/tools.git",
      "dev",
      [first],
      "tool-2",
    );
    expect(duplicate.validationError).toBe("duplicate");
    expect(isDuplicateToolRepository([first], duplicate)).toBe(true);
  });
});

describe("tool repository context", () => {
  it("marks the project writable and tools read-only", () => {
    const context = buildToolRepositoriesSystemContext(
      { fullName: "acme/app", branch: "main", provider: "github" },
      [repo()],
    );
    expect(context).toContain("Project workspace (writable): acme/app");
    expect(context).toContain("Tool repositories (read-only references)");
    expect(context).toContain("never edit, commit, push");
    expect(context).toContain("Do not run setup/install scripts");
    expect(context).toContain(".index.json");
  });

  it("round-trips compact server tags", () => {
    const tags = buildToolRepositoryTags([
      repo({ ref: "release/1.0" }),
      repo({ id: "tool-2", fullName: "acme/other", ref: "" }),
    ]);
    const parsed = parseToolRepositoryTags(tags);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      fullName: "acme/tools",
      provider: "github",
      ref: "release/1.0",
    });
    expect(parsed[1].fullName).toBe("acme/other");
  });

  it("reconstructs Azure DevOps clone URLs from tags", () => {
    const tags = buildToolRepositoryTags([
      repo({
        provider: "azure_devops",
        fullName: "org/project/repo",
        url: "https://dev.azure.com/org/project/_git/repo",
      }),
    ]);
    expect(parseToolRepositoryTags(tags)[0].url).toBe(
      "https://dev.azure.com/org/project/_git/repo",
    );
  });
});

describe("tool repository setup script", () => {
  it("clones shallowly and locks the checkout", () => {
    const script = buildToolRepositorySetupScript(repo());
    expect(script).toMatch(/--depth['"]?\s+['"]?1/);
    expect(script).toContain("--single-branch");
    expect(script).toContain("chmod -R a-w");
    expect(script).toContain("pre-push");
    expect(script).toContain("disabled://read-only");
    expect(script).not.toContain("ghp_");
  });

  it("parses the index marker", () => {
    const output = parseToolRepositorySetupOutput(
      `__TOOL_CLONE_OK__\n__TOOL_INDEX__{"files":["index.ts"],"modules":["index.ts"],"functions":[],"dependencies":[],"readme":"","usage":"","license":"","tools":[{"name":"index.ts","path":"index.ts","kind":"module"}]}`,
    );
    expect(output.cloned).toBe(true);
    expect(output.index?.tools[0].name).toBe("index.ts");
  });
});
