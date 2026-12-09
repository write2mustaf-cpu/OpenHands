import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchGithubSkillCandidates,
  fetchSkillMarkdown,
  githubRawUrlFor,
  parseGithubSkillSource,
} from "#/utils/github-skill-source";

describe("parseGithubSkillSource", () => {
  it("parses the short github:owner/repo/path form", () => {
    expect(
      parseGithubSkillSource("github:OpenHands/extensions/skills/code-review"),
    ).toMatchObject({
      owner: "OpenHands",
      repo: "extensions",
      ref: null,
      path: "skills/code-review",
      nativeSource: "github:OpenHands/extensions",
      repoPath: "skills/code-review",
      rawUrl:
        "https://raw.githubusercontent.com/OpenHands/extensions/HEAD/skills/code-review/SKILL.md",
    });
  });

  it("parses a GitHub tree URL with a ref and a skill path", () => {
    expect(
      parseGithubSkillSource(
        "https://github.com/OpenHands/extensions/tree/main/skills/code-review",
      ),
    ).toMatchObject({
      owner: "OpenHands",
      repo: "extensions",
      ref: "main",
      path: "skills/code-review",
      rawUrl:
        "https://raw.githubusercontent.com/OpenHands/extensions/main/skills/code-review/SKILL.md",
    });
  });

  it("keeps an explicit SKILL.md path and accepts repository shorthand", () => {
    expect(
      parseGithubSkillSource(
        "https://raw.githubusercontent.com/owner/repo/main/skills/review/SKILL.md",
      ),
    ).toMatchObject({
      ref: "main",
      path: "skills/review/SKILL.md",
      repoPath: "skills/review",
      rawUrl:
        "https://raw.githubusercontent.com/owner/repo/main/skills/review/SKILL.md",
    });

    expect(parseGithubSkillSource("owner/repo/skills/review")).toMatchObject({
      nativeSource: "github:owner/repo",
      path: "skills/review",
    });
  });

  it("turns a GitHub API contents URL into a raw markdown URL", () => {
    expect(
      parseGithubSkillSource(
        "https://api.github.com/repos/owner/repo/contents/skills/review/SKILL.md?ref=main",
      ),
    ).toMatchObject({
      owner: "owner",
      repo: "repo",
      ref: "main",
      path: "skills/review/SKILL.md",
      repoPath: "skills/review",
      rawUrl:
        "https://raw.githubusercontent.com/owner/repo/main/skills/review/SKILL.md",
    });
  });

  it("rejects empty input and non-GitHub hosts", () => {
    expect(parseGithubSkillSource("   ")).toBeNull();
    expect(parseGithubSkillSource("https://example.com/owner/repo")).toBeNull();
    expect(parseGithubSkillSource("https://github.com/owner")).toBeNull();
  });
});

describe("GitHub skill fetching", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns only SKILL.md files from the repository tree", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          tree: [
            { path: "skills/review/SKILL.md", type: "blob" },
            { path: "skills/review/README.md", type: "blob" },
            { path: "skills/review", type: "tree" },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const source = parseGithubSkillSource("github:owner/repo/skills")!;
    await expect(fetchGithubSkillCandidates(source)).resolves.toEqual([
      {
        path: "skills/review/SKILL.md",
        rawUrl:
          "https://raw.githubusercontent.com/owner/repo/HEAD/skills/review/SKILL.md",
      },
    ]);
  });

  it("uses an explicit ref override for previews and candidate lookup", async () => {
    const source = parseGithubSkillSource(
      "https://github.com/owner/repo/tree/main/skills/review",
    )!;
    expect(githubRawUrlFor(source, "develop")).toBe(
      "https://raw.githubusercontent.com/owner/repo/develop/skills/review/SKILL.md",
    );

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          tree: [{ path: "skills/review/SKILL.md", type: "blob" }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchGithubSkillCandidates(source, "develop"),
    ).resolves.toEqual([
      {
        path: "skills/review/SKILL.md",
        rawUrl:
          "https://raw.githubusercontent.com/owner/repo/develop/skills/review/SKILL.md",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.github.com/repos/owner/repo/git/trees/develop?recursive=1",
      expect.anything(),
    );
  });

  it("refuses to fetch markdown from a non-GitHub host", async () => {
    await expect(
      fetchSkillMarkdown("https://example.com/SKILL.md"),
    ).rejects.toThrow("UNSUPPORTED_HOST");
  });

  it("rejects skill files larger than 200 KB", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("x", {
          status: 200,
          headers: { "content-length": "200001" },
        }),
      ),
    );

    await expect(
      fetchSkillMarkdown(
        "https://raw.githubusercontent.com/owner/repo/main/SKILL.md",
      ),
    ).rejects.toThrow("FILE_TOO_LARGE");
  });
});
