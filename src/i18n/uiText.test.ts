import { afterEach, expect, it } from "vite-plus/test";
import { appLocales } from "@rawer/shared";
import { defaultLocale, i18n } from "./index";
import { uiMessage, uiText } from "./uiText";
import en from "./messages/en.json";
import ja from "./messages/ja.json";
import zhCN from "./messages/zh-CN.json";
import zhTW from "./messages/zh-TW.json";

const catalogs = { "zh-CN": zhCN, "zh-TW": zhTW, en, ja };
const slots = (value: string) => [...value.matchAll(/\{\{v\d+\}\}/g)].map(([slot]) => slot).sort();

afterEach(async () => {
  await i18n.changeLanguage(defaultLocale);
});

it.each(appLocales)("keeps all UI keys and interpolation slots in %s", (locale) => {
  const catalog = catalogs[locale];
  expect(Object.keys(catalog).sort()).toEqual(Object.keys(zhCN).sort());
  for (const [key, value] of Object.entries(catalog)) {
    expect(value.trim(), key).not.toBe("");
    expect(slots(value), key).toEqual(slots(key));
  }
});

it("updates dynamic messages with the locale while preserving external details", async () => {
  await i18n.changeLanguage("en");
  expect(uiText("裁剪选区")).toBe("Crop area");
  expect(uiMessage("已导出至 /photos/夏日.jpg")).toBe("Exported to /photos/夏日.jpg");
  expect(uiMessage("Unknown external error")).toBe("Unknown external error");
  await i18n.changeLanguage("ja");
  expect(uiText("裁剪选区")).toBe("切り抜き範囲");
  expect(uiMessage("已导出至 /photos/夏日.jpg")).toBe("/photos/夏日.jpgに書き出しました");
});
