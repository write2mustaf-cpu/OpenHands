import { describe, expect, it } from "vitest";
import {
  parseFusionAnalysis,
  safeRelativePath,
  sanitizeCommandOutput,
  validateRepositoryUrl,
} from "./repository-fusion-utils";

describe("repository fusion URL and path guards", () => {
  it("accepts common Git URL forms", () => {
    expect(
      validateRepositoryUrl("https://github.com/openai/example.git"),
    ).toBeNull();
    expect(
      validateRepositoryUrl("git@github.com:openai/example.git"),
    ).toBeNull();
    expect(validateRepositoryUrl("owner/example")).toBeNull();
    expect(
      validateRepositoryUrl("ssh://git@example.com/team/repo.git"),
    ).toBeNull();
  });

  it("rejects shell-like and unsupported URLs", () => {
    expect(validateRepositoryUrl("--upload-pack=evil")).not.toBeNull();
    expect(
      validateRepositoryUrl("https://example.com/repo\nrm -rf /"),
    ).not.toBeNull();
    expect(validateRepositoryUrl("ftp://example.com/repo")).not.toBeNull();
    expect(validateRepositoryUrl("")).not.toBeNull();
  });

  it("rejects traversal and absolute paths", () => {
    expect(safeRelativePath("src/feature/index.ts")).toBe(
      "src/feature/index.ts",
    );
    expect(safeRelativePath("./src/index.ts")).toBe("src/index.ts");
    expect(safeRelativePath("../secret")).toBeNull();
    expect(safeRelativePath("/etc/passwd")).toBeNull();
    expect(safeRelativePath("src/../../secret")).toBeNull();
  });

  it("redacts credentials from command output", () => {
    expect(
      sanitizeCommandOutput("https://user:secret@github.com/org/repo.git"),
    ).toContain("<redacted>@");
    expect(
      sanitizeCommandOutput("https://example.com?token=abc123"),
    ).not.toContain("abc123");
  });
});

describe("parseFusionAnalysis", () => {
  it("normalizes a valid analyzer response", () => {
    const analysis = parseFusionAnalysis(
      JSON.stringify({
        base: {
          name: "base",
          branch: "main",
          commit: "abc1234",
          fileCount: 2,
          totalBytes: 100,
          languages: { TypeScript: 2 },
          packageName: "base",
          dependencies: { react: "18.2.0" },
        },
        source: {
          name: "source",
          branch: "main",
          commit: "def5678",
          fileCount: 3,
          totalBytes: 200,
          languages: { TypeScript: 3 },
          packageName: "source",
          dependencies: { react: "18.3.0" },
        },
        features: [
          {
            id: "src-feature",
            name: "feature",
            path: "src/feature",
            files: ["src/feature/index.ts"],
            extraFiles: ["../escape.ts"],
            symbols: [
              { name: "run", kind: "symbol", file: "src/feature/index.ts" },
            ],
            conflictFiles: ["src/feature/index.ts"],
            externalDependencies: { zod: "3.23.0" },
          },
        ],
        sharedFeatures: ["src/feature"],
        conflicts: {
          files: ["src/feature/index.ts"],
          symbols: [],
          dependencies: [{ name: "react", base: "18.2.0", source: "18.3.0" }],
        },
      }),
      {
        session: "fusion-1",
        workingDir: "workspace/project",
        baseDir: "workspace/project/.openhands/fusion/fusion-1/base",
        sourceDir: "workspace/project/.openhands/fusion/fusion-1/source",
      },
    );

    expect(analysis.base.packageName).toBe("base");
    expect(analysis.features[0]).toMatchObject({
      id: "src-feature",
      name: "feature",
      fileCount: 1,
      conflictFiles: ["src/feature/index.ts"],
    });
    expect(analysis.features[0].extraFiles).toEqual([]);
    expect(analysis.conflicts.dependencies).toEqual([
      { name: "react", base: "18.2.0", source: "18.3.0" },
    ]);
  });

  it("rejects incomplete analyzer output", () => {
    expect(() =>
      parseFusionAnalysis("{}", {
        session: "fusion-1",
        workingDir: "workspace/project",
        baseDir: "base",
        sourceDir: "source",
      }),
    ).toThrow("incomplete");
  });
});
