import type { PhotoAdjustments } from "@/features/projects/types";
import { drawBitmapAdjustments } from "./bitmap-adjustments";
import { disposeBitmapEffects } from "./bitmap-effects-renderer";
import { hasActiveLensBlur } from "./lens-blur";
import { LensBlurPreview } from "./lens-blur-preview";
import type { RawPreviewFrame } from "./raw-preview-renderer";

/** Keep the developed image while the brush changes only depth. */
export class BitmapPreviewRenderer {
  readonly canvas = document.createElement("canvas");
  private base = document.createElement("canvas");
  private blur = new LensBlurPreview();
  private source?: HTMLImageElement;
  private baseKey?: string;
  private aberration?: [number, number];
  private revision = 0;
  render(
    image: HTMLImageElement,
    values: PhotoAdjustments,
    maxDimension = Infinity,
    interactive = false,
  ): RawPreviewFrame {
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale)),
      height = Math.max(1, Math.round(image.naturalHeight * scale));
    const key = JSON.stringify({ ...values, lensBlur: undefined });
    if (
      this.source !== image ||
      this.base.width !== width ||
      this.base.height !== height ||
      key !== this.baseKey
    ) {
      this.base.width = width;
      this.base.height = height;
      const context = this.base.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("无法生成照片预览");
      this.aberration = drawBitmapAdjustments(
        context,
        image,
        { ...values, lensBlur: undefined },
        { gpuEffects: true, detail: { scale } },
      );
      this.baseKey = key;
      this.source = image;
    }
    const output = hasActiveLensBlur(values.lensBlur)
      ? this.blur.render(this.base, values.lensBlur!, { lensBlurInteractive: interactive })
      : this.base;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const context = this.canvas.getContext("2d");
    if (!context) throw new Error("无法显示照片预览");
    context.clearRect(0, 0, width, height);
    context.drawImage(output, 0, 0);
    return { canvas: this.canvas, revision: ++this.revision, aberration: this.aberration };
  }
  dispose() {
    this.blur.dispose();
    disposeBitmapEffects(this.base);
    this.source = undefined;
    this.baseKey = undefined;
  }
}
