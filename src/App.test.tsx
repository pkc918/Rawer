import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import App from "@/App";

describe("app shell", () => {
  it("renders the sidebar and content viewport with the shared UI providers", () => {
    const markup = renderToString(<App />);

    expect(markup).toContain('aria-label="首页"');
    expect(markup).toContain('aria-label="用户"');
    expect(markup).toContain('aria-label="产品工作区"');
    expect(markup).toContain('data-slot="scroll-area-viewport"');
  });
});
