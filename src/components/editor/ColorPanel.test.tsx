import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { ColorPanel } from "./ColorPanel";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { createPhotoEditorState } from "@/features/editor/editor-parameters";

// Render the panel contents independently of the collapsed section shell.
vi.mock("@/components/editor/AdjustmentSection", () => ({
  AdjustmentSection: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));

describe("colour panel compatibility", () => {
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
