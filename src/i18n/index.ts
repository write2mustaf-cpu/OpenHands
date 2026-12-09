import { createInstance, type i18n as I18nInstance } from "i18next";
import Backend from "i18next-http-backend";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import { buildAgentCanvasPath } from "#/utils/base-path";
import { SUPPORTED_LANGUAGE_CODES } from "./language-codes";

// Re-export so library consumers (`@openhands/agent-canvas/i18n`) keep working
// without pulling the 1 MB `translation.json` into the app build. Rollup drops
// this re-export when the consumer does not reference `translationResources`,
// which is the case for the app entry that uses i18next-http-backend.
export { translationResources, type TranslationResources } from "./resources";

export const OPENHANDS_I18N_NAMESPACE = "openhands";

export const AvailableLanguages = [
  { label: "English", value: "en" },
  { label: "日本語", value: "ja" },
  { label: "简体中文", value: "zh-CN" },
  { label: "繁體中文", value: "zh-TW" },
  { label: "한국어", value: "ko-KR" },
  { label: "Norsk", value: "no" },
  { label: "العربية", value: "ar" },
  { label: "Deutsch", value: "de" },
  { label: "Français", value: "fr" },
  { label: "Italiano", value: "it" },
  { label: "Português", value: "pt" },
  { label: "Español", value: "es" },
  { label: "Català", value: "ca" },
  { label: "Türkçe", value: "tr" },
  { label: "Українська", value: "uk" },
  { label: "Bahasa Indonesia", value: "id" },
] as const;

const initializationPromises = new WeakMap<I18nInstance, Promise<unknown>>();

const SUPPORTED_LANGUAGE_CODE_SET = new Set<string>(SUPPORTED_LANGUAGE_CODES);

/**
 * Android WebView often reports a regional tag such as `ar-EG` or `en-GB`.
 * The app ships base files (`ar`, `en`), and `nonExplicitSupportedLngs` is
 * off, so normalize the detected tag before i18next resolves it.
 */
export function normalizeDetectedLanguage(language: string): string {
  const lower = language.trim().toLowerCase();
  if (SUPPORTED_LANGUAGE_CODE_SET.has(lower)) return lower;
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("ko")) return "ko-KR";
  const base = lower.split("-")[0];
  return SUPPORTED_LANGUAGE_CODE_SET.has(base) ? base : "en";
}

const initializeI18n = (instance: I18nInstance) => {
  if (!initializationPromises.has(instance)) {
    const initPromise = instance
      .use(Backend)
      .use(LanguageDetector)
      .use(initReactI18next)
      .init({
        // Arabic is fully translated and is the app's primary RTL locale;
        // skipping the English fallback there avoids a second 50 KB locale
        // request on every cold load. Other locales keep the English fallback.
        fallbackLng: { default: ["en"], ar: [] },
        debug: import.meta.env.NODE_ENV === "development",
        detection: {
          convertDetectedLanguage: normalizeDetectedLanguage,
        },
        supportedLngs: AvailableLanguages.map((lang) => lang.value),
        nonExplicitSupportedLngs: false,
        ns: [OPENHANDS_I18N_NAMESPACE],
        defaultNS: OPENHANDS_I18N_NAMESPACE,
        fallbackNS: OPENHANDS_I18N_NAMESPACE,
        backend: {
          loadPath: buildAgentCanvasPath("/locales/{{lng}}/{{ns}}.json"),
        },
        // React escapes interpolated values at render time; leaving i18next's
        // default escaping on double-escapes them, turning paths like
        // "~/.codex/auth.json" into "~&#x2F;.codex&#x2F;auth.json".
        // Safe to disable globally: every translation renders through React
        // (no dangerouslySetInnerHTML on translated strings), which is the
        // standard react-i18next setup.
        interpolation: {
          escapeValue: false,
        },
      });

    initializationPromises.set(instance, initPromise);
  }

  return instance;
};

export const createAgentServerI18n = () => initializeI18n(createInstance());

let defaultI18n: I18nInstance | null = null;
let activeI18n: I18nInstance | null = null;

export const getDefaultI18n = () => {
  if (!defaultI18n) {
    defaultI18n = createAgentServerI18n();
  }

  return defaultI18n;
};

export const getI18n = () => activeI18n ?? getDefaultI18n();

export const setI18n = (instance?: I18nInstance | null) => {
  activeI18n = instance ?? getDefaultI18n();
  return activeI18n;
};

export const waitForI18n = async (instance = getDefaultI18n()) => {
  await initializationPromises.get(instance);
  return instance;
};

const withNamespace = (options?: unknown) => {
  if (!options) {
    return { ns: OPENHANDS_I18N_NAMESPACE };
  }

  if (typeof options === "object" && !Array.isArray(options)) {
    return {
      ns: OPENHANDS_I18N_NAMESPACE,
      ...(options as Record<string, unknown>),
    };
  }

  return options;
};

const i18n = new Proxy({} as I18nInstance, {
  get: (_target, prop) => {
    const instance = getI18n();

    if (prop === "t") {
      return (key: string, options?: unknown) =>
        instance.t(key, withNamespace(options) as never);
    }

    if (prop === "exists") {
      return (key: string, options?: unknown) =>
        instance.exists(key, withNamespace(options) as never);
    }

    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
  set: (_target, prop, value) => {
    const instance = getI18n();
    return Reflect.set(instance, prop, value, instance);
  },
}) as I18nInstance;

export default i18n;
