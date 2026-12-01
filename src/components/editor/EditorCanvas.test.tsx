import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { defaultAdjustments } from "@/features/editor/editor-state";
import { EditorCanvas } from "./EditorCanvas";

const props = {
  photo: { id: "sony", name: "photo.ARW", isRaw: true },
  adjustments: defaultAdjustments,
  onZoomChange: () => {},
};
describe("RAW canvas loading and errors", () => {
  it("shows loading before pixels arrive without labelling a supported RAW as unsupported", () => {
    const markup = renderToString(<EditorCanvas {...props} loadingMessage="正在读取 RAW 原片…" />);
    expect(markup).toContain('role="status"');
    expect(markup).toContain("正在读取 RAW 原片");
    expect(markup).not.toContain("暂不支持此格式");
  });
  it("shows the actual decode error instead of a generic format claim", () => {
    const markup = renderToString(
      <EditorCanvas {...props} errorMessage="RAW 缺少有效的拍摄白平衡" />,
    );
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("RAW 缺少有效的拍摄白平衡");
    expect(markup).not.toContain("暂不支持此格式");
  });
  it("renders a draggable divider for original comparison", () => {
    const markup = renderToString(
      <EditorCanvas
        {...props}
        photo={{ id: "photo", name: "photo.jpg", previewUrl: "blob:original" }}
        comparison={{ position: 0.5, onChange: () => {} }}
      />,
    );
    expect(markup).toContain('aria-label="原图对比位置"');
    expect(markup).toContain('aria-valuenow="50"');
    expect(markup).toContain("clip-path:inset(0 50% 0 0)");
  });

  it("reserves space for floating panels only when fitting the photo", () => {
    const markup = renderToString(<EditorCanvas {...props} fitAreaClassName="mr-80 mb-14" />);
    expect(markup).not.toMatch(/aria-label="图片画布"[^>]*mr-80/);
    expect(markup).toContain(
      'aria-hidden="true" class="pointer-events-none invisible absolute inset-0 mr-80 mb-14"',
    );
  });
});
