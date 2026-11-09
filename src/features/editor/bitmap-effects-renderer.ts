import { disposeLensBlur } from "./lens-blur-renderer";
import fragmentShader from "../../../src-tauri/crates/rawer-engine/src/preview.frag?raw";
import type { PhotoAdjustments } from "@/features/projects/types";
import { RawPreviewRenderer, type DetailRenderOptions } from "./raw-preview-renderer";

const renderers = new WeakMap<HTMLCanvasElement, RawPreviewRenderer>();

export function disposeBitmapEffects(canvas: HTMLCanvasElement) {
  disposeLensBlur(canvas);
  renderers.get(canvas)?.dispose();
  renderers.delete(canvas);
}

/** GPU effects for bounded opaque previews; transparent images/export use CPU. */
export function drawBitmapEffects(
  context: CanvasRenderingContext2D,
  pixels: Uint8ClampedArray,
  p: PhotoAdjustments,
  options?: DetailRenderOptions,
) {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return false;
  const canvas = context.canvas;
  try {
    let renderer = renderers.get(canvas);
    if (!renderer?.available) {
      renderer?.dispose();
      renderer = new RawPreviewRenderer(canvas, fragmentShader);
      renderers.set(canvas, renderer);
    } else renderer.uploadBitmap(canvas);
    const frame = renderer.render(
      {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        texture: p.texture,
        clarity: p.clarity,
        dehaze: p.dehaze,
        vignette: p.vignette,
        grain: p.grain,
        grainSize: p.grainSize,
        grainRoughness: p.grainRoughness,
        curves: p.curves,
        mixer: p.mixer,
        grading: p.grading,
        calibration: p.calibration,
        details: p.details,
        optics: p.optics,
      },
      options,
    );
    context.filter = "none";
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(frame.canvas, 0, 0);
    return frame;
  } catch {
    disposeBitmapEffects(canvas);
    return false;
  }
}
