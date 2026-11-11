import { renderToString } from "react-dom/server";
import type { ComponentProps, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { LightPanel } from "./LightPanel";
import { EffectsPanel } from "./EffectsPanel";
import { ColorPanel } from "./ColorPanel";
import { createPhotoEditorState } from "@/features/editor/editor-parameters";
import { TooltipProvider } from "@/components/ui/tooltip";

const controls = vi.hoisted(() => [] as ComponentProps<typeof AdjustmentSlider>[]);
vi.mock("./AdjustmentSlider", () => ({
  AdjustmentSlider: (props: ComponentProps<typeof AdjustmentSlider>) => {
    controls.push(props);
    return null;
  },
}));
vi.mock("./AdjustmentSection", () => ({
  AdjustmentSection: ({ children }: { children: ReactNode }) => (
    <TooltipProvider>
      <section>{children}</section>
    </TooltipProvider>
  ),
}));

beforeEach(() => controls.splice(0));
describe("adjustment control defaults", () => {
  it("resets light controls individually without changing other parameters", () => {
    const change = vi.fn();
    const state = createPhotoEditorState({ id: "photo" });
    renderToString(<LightPanel values={state.values.light} onChange={change} />);
    expect(controls).toHaveLength(6);
    controls.forEach((control) => {
      change.mockClear();
      control.onReset!();
      expect(change).toHaveBeenCalledTimes(1);
      const patch = change.mock.calls[0][0];
      expect(Object.keys(patch)).toHaveLength(1);
      expect(Object.values(patch)).toEqual([0]);
    });
  });

  it("uses the nonzero grain defaults rather than resetting every effect to zero", () => {
    const change = vi.fn();
    const state = createPhotoEditorState({ id: "photo" });
    renderToString(<EffectsPanel values={state.values.effects} onChange={change} />);
    for (const [label, patch] of [
      ["纹理", { texture: 0 }],
      ["大小", { grainSize: 25 }],
      ["粗糙度", { grainRoughness: 50 }],
    ] as const) {
      controls.find((control) => control.label === label)!.onReset!();
      expect(change).toHaveBeenLastCalledWith(patch);
    }
  });

  it("resets RAW coordinates independently and restores as-shot after both are cleared", () => {
    const state = createPhotoEditorState({ id: "raw", isRaw: true });
    let values = {
      ...state.values.color,
      whiteBalance: "custom" as const,
      temperature: 4800,
      tint: 12,
    };
    const change = vi.fn((patch) => {
      values = { ...values, ...patch };
    });
    const render = () => {
      controls.splice(0);
      renderToString(
        <ColorPanel raw values={values} defaults={state.defaults.color} onChange={change} />,
      );
    };
    render();
    controls.find((control) => control.label === "色温")!.onReset!();
    expect(values).toMatchObject({ temperature: null, tint: 12, whiteBalance: "custom" });
    render();
    controls.find((control) => control.label === "色调")!.onReset!();
    expect(values).toMatchObject({ temperature: null, tint: null, whiteBalance: "as-shot" });
  });

  it("restores numeric relative white balance defaults for ordinary images", () => {
    const state = createPhotoEditorState({ id: "jpeg" });
    const change = vi.fn();
    renderToString(
      <ColorPanel
        values={{ ...state.values.color, temperature: 35 }}
        defaults={state.defaults.color}
        onChange={change}
      />,
    );
    controls.find((control) => control.label === "相对色温")!.onReset!();
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0, tint: 0, whiteBalance: "as-shot" }),
    );
  });
});
