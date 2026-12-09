// Text direction and the pre-paint language bootstrap.
//
// i18next persists the chosen language in localStorage, but the settings-backed
// language arrives asynchronously. Without a head script the document starts as
// `lang="en" dir="ltr"` and flips after hydration, which shows Arabic users a
// left-to-right flash and a layout jump. The bootstrap below applies the cached
// language before the body paints; `useSyncDocumentLanguage` keeps it in sync
// afterwards.

import { SUPPORTED_LANGUAGE_CODES } from "./language-codes";

export type TextDirection = "ltr" | "rtl";

/** i18next-browser-languagedetector's default localStorage key. */
export const I18N_LANGUAGE_STORAGE_KEY = "i18nextLng";

// Base language subtags that are written right-to-left.
const RTL_LANGUAGE_BASES: ReadonlySet<string> = new Set([
  "ar",
  "arc",
  "azb",
  "ckb",
  "dv",
  "fa",
  "he",
  "ku",
  "nqo",
  "ps",
  "sd",
  "ug",
  "ur",
  "yi",
]);

function baseLanguage(language: string): string {
  return language.trim().toLowerCase().split(/[-_]/)[0];
}

export function isRtlLanguage(language: string | null | undefined): boolean {
  if (!language) return false;
  return RTL_LANGUAGE_BASES.has(baseLanguage(language));
}

export function getTextDirection(
  language: string | null | undefined,
): TextDirection {
  return isRtlLanguage(language) ? "rtl" : "ltr";
}

/** Runs in the document head before the body paints or React hydrates. */
export const TEXT_DIRECTION_BOOTSTRAP_SCRIPT = `(() => {
  const rtlBases = new Set(${JSON.stringify([...RTL_LANGUAGE_BASES])});
  const supportedLanguages = new Set(${JSON.stringify(SUPPORTED_LANGUAGE_CODES)});
  const assetBase = ${JSON.stringify(import.meta.env.BASE_URL || "/")};
  const normalizeLanguage = (value) => {
    const lower = String(value).trim().toLowerCase();
    if (supportedLanguages.has(lower)) return lower;
    if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk")) return "zh-TW";
    if (lower.startsWith("zh")) return "zh-CN";
    if (lower.startsWith("ko")) return "ko-KR";
    const base = lower.split(/[-_]/)[0];
    return supportedLanguages.has(base) ? base : "en";
  };

  let language = "en";
  try {
    language =
      localStorage.getItem(${JSON.stringify(I18N_LANGUAGE_STORAGE_KEY)}) ||
      navigator.language ||
      "en";
  } catch {}
  const normalizedLanguage = normalizeLanguage(language);
  const base = normalizedLanguage.split("-")[0];
  const root = document.documentElement;
  root.lang = normalizedLanguage;
  root.dir = rtlBases.has(base) ? "rtl" : "ltr";

  try {
    const preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "fetch";
    preload.setAttribute("fetchpriority", "high");
    preload.dataset.i18nPreload = "true";
    preload.href = assetBase + "locales/" + normalizedLanguage + "/openhands.json";
    document.head.appendChild(preload);
  } catch {}
})();`;
