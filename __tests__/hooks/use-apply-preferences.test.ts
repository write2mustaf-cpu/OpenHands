import { beforeEach, describe, expect, it } from "vitest";

import { applyPreferencesToDocument } from "#/hooks/use-apply-preferences";

describe("applyPreferencesToDocument", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("dir");
    document.documentElement.removeAttribute("style");
  });

  it("applies the persisted theme through the color theme runtime", () => {
    applyPreferencesToDocument({ theme: "light-plus" });

    expect(window.localStorage.getItem("openhands-color-theme")).toBe(
      "light-plus",
    );
  });

  it("ignores a theme that is not in the catalog", () => {
    applyPreferencesToDocument({ theme: "not-a-theme" });

    expect(window.localStorage.getItem("openhands-color-theme")).toBeNull();
  });

  it("sets the document direction only for explicit rtl or ltr", () => {
    applyPreferencesToDocument({ text_direction: "rtl" });
    expect(document.documentElement.dir).toBe("rtl");

    applyPreferencesToDocument({ text_direction: "auto" });
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("scales the root font and records density and motion", () => {
    applyPreferencesToDocument({
      font_scale: 1.25,
      density: "compact",
      animations: false,
    });

    expect(document.documentElement.style.fontSize).toBe("20px");
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(document.documentElement.dataset.animations).toBe("off");
  });
});
