import { useTranslation } from "react-i18next";
import { defaultLocale, i18n } from "./index";
import en from "./messages/en.json";

type Value = string | number | boolean | null | undefined;

const placeholder = /\{\{v(\d+)\}\}/g;

export function uiText(source: string, values: readonly Value[] = []): string {
  const locale = i18n.resolvedLanguage ?? defaultLocale;
  const localized = i18n.getResource(locale, "ui", source, { keySeparator: false });
  const pattern = typeof localized === "string" ? localized : source;
  return pattern.replace(placeholder, (slot, index: string) => {
    const value = values[Number(index) - 1];
    return value === undefined || value === null ? slot : String(value);
  });
}

export function useUiText() {
  useTranslation();
  return uiText;
}

const messagePatterns = Object.keys(en)
  .filter((source) => /\{\{v\d+\}\}/.test(source) && /\p{Script=Han}/u.test(source))
  .sort((left, right) => right.length - left.length)
  .map((source) => {
    const slots = [...source.matchAll(placeholder)].map((match) => Number(match[1]) - 1);
    const parts = source.split(placeholder);
    const expression = parts
      .map((part, index) =>
        index % 2 ? "([\\s\\S]*?)" : part.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&"),
      )
      .join("");
    return { source, slots, pattern: new RegExp("^" + expression + "$") };
  });

/** Localize known application diagnostics, preserving external error details. */
export function uiMessage(message: string): string {
  const source = message.startsWith("Error: ") ? message.slice(7) : message;
  const translated = uiText(source);
  if (translated !== source) return translated;
  for (const { source: template, slots, pattern } of messagePatterns) {
    const matches = source.match(pattern);
    if (!matches) continue;
    const values: string[] = [];
    slots.forEach((slot, index) => {
      values[slot] = matches[index + 1];
    });
    return uiText(template, values);
  }
  return message;
}
