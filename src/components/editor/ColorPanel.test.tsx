import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { ColorPanel } from "./ColorPanel";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { createPhotoEditorState } from "@/features/editor/editor-parameters";
import { TooltipProvider } from "@/components/ui/tooltip";

// Render the panel contents independently of the collapsed section shell.
vi.mock("@/components/editor/AdjustmentSection", () => ({
  AdjustmentSection: ({ children }: { children: ReactNode }) => (
    <TooltipProvider>
      <section>{children}</section>
    </TooltipProvider>
  ),
}));

describe("colour panel compatibility", () => {
  it("displays converted RAW coordinates in the existing controls", () => {
    const state = createPhotoEditorState(
      { id: "raw", isRaw: true },
      {
        whiteBalance: {
          cameraToWorking: [],
          xyzToCamera: [],
          asShotGains: [],
          asShot: { temperature: 5200, tint: 12 },
        },
      },
    );
    const markup = renderToString(
      <ColorPanel
        raw
        values={state.values.color}
        defaults={state.defaults.color}
        onChange={() => {}}
      />,
    );
    expect(markup.match(/<input[^>]*aria-label="色温数值"[^>]*>/)?.[0]).toContain('value="5200"');
    expect(markup.match(/<input[^>]*aria-label="色调数值"[^>]*>/)?.[0]).toContain('value="12"');
  });
  it("keeps the original colour controls without adding development information", () => {
    const state = createPhotoEditorState({ id: "raw", isRaw: true });
    const markup = renderToString(
      <ColorPanel
        raw
        values={state.values.color}
        defaults={state.defaults.color}
        onChange={() => {}}
      />,
    );
    for (const label of ["白平衡", "色温", "色调", "自然饱和度", "饱和度"])
      expect(markup).toContain(label);
    for (const label of ["配置文件", "基础显影", "相机匹配", "原照影调曲线"])
      expect(markup).not.toContain(label);
    expect(markup).not.toContain("原照设置");
    expect(markup).not.toContain("自定义");
    expect(markup).toContain('aria-label="重置白平衡"');
    for (const label of ["色温", "色调"]) {
      const input = markup.match(new RegExp(`<input[^>]*aria-label="${label}数值"[^>]*>`))?.[0];
      expect(input).toBeDefined();
      expect(input).not.toContain('disabled=""');
      expect(input).toContain('value=""');
    }
    expect(state.values.color.temperature).toBeNull();
    expect(state.values.color.tint).toBeNull();
  });

  it("honours explicit disabling while allowing unset coordinates to be edited", () => {
    for (const disabled of [false, true]) {
      const markup = renderToString(
        <AdjustmentSlider label="色温" value={undefined} disabled={disabled} onChange={() => {}} />,
      );
      const input = markup.match(/<input[^>]*>/)?.[0];
      expect(input).toContain('placeholder="—"');
      expect(input?.includes('disabled=""')).toBe(disabled);
    }
  });
});
