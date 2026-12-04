export const appLocales = ["zh-CN", "zh-TW", "en", "ja"] as const;
export type AppLocale = (typeof appLocales)[number];
export const defaultAppLocale = "zh-CN" satisfies AppLocale;

export function resolveAppLocale(value: unknown): AppLocale {
  return appLocales.find((locale) => locale === value) ?? defaultAppLocale;
}
