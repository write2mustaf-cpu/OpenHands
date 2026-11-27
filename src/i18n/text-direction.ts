// Text direction and the pre-paint language bootstrap.
//
// i18next persists the chosen language in localStorage, but the settings-backed
// language arrives asynchronously. Without a head script the document starts as
// `lang="en" dir="ltr"` and flips after hydration, which shows Arabic users a
// left-to-right flash and a layout jump. The bootstrap below applies the cached
// language before the body paints; `useSyncDocumentLanguage` keeps it in sync
// afterwards.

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
  let language = "en";
  try {
    language =
      localStorage.getItem(${JSON.stringify(I18N_LANGUAGE_STORAGE_KEY)}) ||
      navigator.language ||
      "en";
  } catch {}
  const base = String(language).trim().toLowerCase().split(/[-_]/)[0];
  const root = document.documentElement;
  root.lang = String(language);
  root.dir = rtlBases.has(base) ? "rtl" : "ltr";
})();`;
