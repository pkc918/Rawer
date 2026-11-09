import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { defaultAdjustments } from "@/features/editor/editor-state";
import { EditorCanvas } from "./EditorCanvas";

const props = {
  photo: { id: "sony", name: "photo.ARW", isRaw: true },
  adjustments: defaultAdjustments,
  original: false,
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
});
