import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { appLocales, defaultAppLocale, resolveAppLocale } from "@rawer/shared";
import en from "./locales/en.json";
import ja from "./locales/ja.json";
import zhCN from "./locales/zh-CN.json";
import zhTW from "./locales/zh-TW.json";
import uiEn from "./messages/en.json";
import uiJa from "./messages/ja.json";
import uiZhCN from "./messages/zh-CN.json";
import uiZhTW from "./messages/zh-TW.json";

export const defaultLocale = defaultAppLocale;
const storageKey = "rawer-locale";

export const appLanguages = [
  { value: "zh-CN", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
] as const;

type AppLocale = (typeof appLanguages)[number]["value"];
const translations = { "zh-CN": zhCN, "zh-TW": zhTW, en, ja } satisfies Record<
  AppLocale,
  typeof zhCN
>;
const uiMessages = { "zh-CN": uiZhCN, "zh-TW": uiZhTW, en: uiEn, ja: uiJa };

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof zhCN };
    strictKeyChecks: true;
  }
}

function readLocale() {
  if (typeof window === "undefined") return defaultLocale;
  try {
    const saved = window.localStorage.getItem(storageKey);
    return resolveAppLocale(saved);
  } catch {
    return defaultLocale;
  }
}

export const i18n = i18next.createInstance();

i18n.on("languageChanged", (locale) => {
  if (typeof window === "undefined") return;
  document.documentElement.lang = locale;
  try {
    window.localStorage.setItem(storageKey, locale);
  } catch {
    // The language still works for the current session if storage is unavailable.
  }
});

void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(
    appLocales.map((locale) => [
      locale,
      { translation: translations[locale], ui: uiMessages[locale] },
    ]),
  ),
  lng: readLocale(),
  fallbackLng: defaultLocale,
  supportedLngs: [...appLocales],
  load: "currentOnly",
  initAsync: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false },
});
