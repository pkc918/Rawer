import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import App from "@/App";
import { defaultLocale, i18n } from "@/i18n";

describe("app shell", () => {
  it("renders the sidebar and content viewport with the shared UI providers", () => {
    const markup = renderToString(<App />);

    expect(markup).toContain('aria-label="首页"');
    expect(markup).toMatch(
      /<button(?=[^>]*aria-label="设置")(?=[^>]*aria-haspopup="dialog")[^>]*>/,
    );
    expect(markup).toContain('aria-label="产品工作区"');
    expect(markup).toContain('data-slot="scroll-area-viewport"');
  });

  it.each([
    ["zh-TW", "首頁", "設定"],
    ["en", "Home", "Settings"],
    ["ja", "ホーム", "設定"],
  ])("renders navigation and its settings trigger in %s", async (locale, home, settings) => {
    try {
      await i18n.changeLanguage(locale);
      const markup = renderToString(<App />);
      expect(markup).toContain(`aria-label="${home}"`);
      expect(markup).toContain(`aria-label="${settings}"`);
    } finally {
      await i18n.changeLanguage(defaultLocale);
    }
  });
});
