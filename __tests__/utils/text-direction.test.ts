import { afterEach, describe, expect, it } from "vitest";
import {
  getTextDirection,
  isRtlLanguage,
  TEXT_DIRECTION_BOOTSTRAP_SCRIPT,
} from "#/i18n/text-direction";

describe("isRtlLanguage", () => {
  it("recognises right-to-left base languages and their regional variants", () => {
    expect(isRtlLanguage("ar")).toBe(true);
    expect(isRtlLanguage("ar-SA")).toBe(true);
    expect(isRtlLanguage("he-IL")).toBe(true);
    expect(isRtlLanguage("fa")).toBe(true);
    expect(isRtlLanguage("UR")).toBe(true);
  });

  it("treats left-to-right languages and empty input as LTR", () => {
    expect(isRtlLanguage("en")).toBe(false);
    expect(isRtlLanguage("ja-JP")).toBe(false);
    expect(isRtlLanguage("")).toBe(false);
    expect(isRtlLanguage(null)).toBe(false);
    expect(isRtlLanguage(undefined)).toBe(false);
  });
});

describe("getTextDirection", () => {
  it("returns rtl for Arabic and ltr otherwise", () => {
    expect(getTextDirection("ar")).toBe("rtl");
    expect(getTextDirection("en")).toBe("ltr");
  });
});

describe("TEXT_DIRECTION_BOOTSTRAP_SCRIPT", () => {
  const originalLanguage = window.localStorage.getItem("i18nextLng");
  const originalLang = document.documentElement.lang;
  const originalDir = document.documentElement.dir;

  afterEach(() => {
    if (originalLanguage === null) {
      window.localStorage.removeItem("i18nextLng");
    } else {
      window.localStorage.setItem("i18nextLng", originalLanguage);
    }
    document.documentElement.lang = originalLang;
    document.documentElement.dir = originalDir;
    document.head
      .querySelectorAll('link[data-i18n-preload="true"]')
      .forEach((link) => link.remove());
  });

  it("applies the persisted Arabic language and rtl direction", () => {
    window.localStorage.setItem("i18nextLng", "ar");
    (0, eval)(TEXT_DIRECTION_BOOTSTRAP_SCRIPT);

    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("keeps ltr for a persisted English language", () => {
    window.localStorage.setItem("i18nextLng", "en");
    (0, eval)(TEXT_DIRECTION_BOOTSTRAP_SCRIPT);

    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("preloads the normalized locale file", () => {
    window.localStorage.setItem("i18nextLng", "ar-EG");
    (0, eval)(TEXT_DIRECTION_BOOTSTRAP_SCRIPT);

    const preload = document.head.querySelector<HTMLLinkElement>(
      'link[data-i18n-preload="true"]',
    );

    expect(preload?.rel).toBe("preload");
    expect(preload?.as).toBe("fetch");
    expect(preload?.getAttribute("fetchpriority")).toBe("high");
    expect(preload?.getAttribute("href")).toBe("/locales/ar/openhands.json");
  });
});
