import { useUiText } from "@/i18n/uiText";
import { useLayoutEffect, useRef } from "react";
import { previewDepthGrid, defocus, type LensBlurSettings } from "@/features/editor/lens-blur";

/** A view-only depth display. Never enters the adjustment or export pipeline. */
export function LensBlurOverlay({
  settings,
  aspect,
}: {
  settings: LensBlurSettings;
  aspect: number;
}) {
  const translateUi = useUiText();
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const grid = previewDepthGrid(settings, aspect || 1);
    target.width = grid.width;
    target.height = grid.height;
    const context = target.getContext("2d");
    if (!context) return;
    const pixels = context.createImageData(grid.width, grid.height);
    for (let i = 0; i < grid.values.length; i++) {
      const depth = grid.values[i],
        focus = 1 - defocus(depth, settings);
      const near = depth < settings.focusNear / 100;
      const color = near ? [245, 158, 70] : [139, 92, 246];
      pixels.data[i * 4] = color[0] * (1 - focus) + 34 * focus;
      pixels.data[i * 4 + 1] = color[1] * (1 - focus) + 211 * focus;
      pixels.data[i * 4 + 2] = color[2] * (1 - focus) + 238 * focus;
      pixels.data[i * 4 + 3] = 175;
    }
    context.putImageData(pixels, 0, 0);
  }, [settings, aspect]);
  return (
    <canvas
      ref={canvas}
      aria-label={translateUi("镜头模糊深度预览：橙色近景，青色清晰，紫色远景")}
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
