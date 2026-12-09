// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeProjectDir } from "../../preview/preview-service.mjs";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("normalizeProjectDir", () => {
  it("anchors relative conversation workspaces at the sandbox root", () => {
    expect(normalizeProjectDir("workspace/project")).toBe("/workspace/project");
  });

  it("keeps absolute paths unchanged", () => {
    expect(normalizeProjectDir("/srv/app")).toBe("/srv/app");
  });

  it("honors an explicit workspace root", () => {
    vi.stubEnv("PREVIEW_WORKSPACE_ROOT", "/srv/workspaces");
    expect(normalizeProjectDir("app")).toBe("/srv/workspaces/app");
  });

  it("returns an empty string for a missing path", () => {
    expect(normalizeProjectDir("")).toBe("");
  });
});
