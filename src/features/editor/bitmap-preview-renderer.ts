import { RetouchPreview } from "./retouch-renderer";
import type { PhotoAdjustments } from "@/features/projects/types";
import { drawBitmapAdjustments } from "./bitmap-adjustments";
import { disposeBitmapEffects } from "./bitmap-effects-renderer";
import { hasActiveLensBlur } from "./lens-blur";
import { LensBlurPreview } from "./lens-blur-preview";
import type { RawPreviewFrame } from "./raw-preview-renderer";

/** Keep the developed image while the brush changes only depth. */
export class BitmapPreviewRenderer {
  private base = document.createElement("canvas");
  private output = this.base;
  get canvas() {
    return this.output;
  }
  private retouch = new RetouchPreview();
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
    const key = JSON.stringify({
      ...values,
      lensBlur: undefined,
      retouch: undefined,
      blemishes: undefined,
      crop: undefined,
      geometry: undefined,
    });
    if (
      this.source !== image ||
      this.base.width !== width ||
      this.base.height !== height ||
      key !== this.baseKey
    ) {
      if (this.base.width !== width) this.base.width = width;
      if (this.base.height !== height) this.base.height = height;
      const context = this.base.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("无法生成照片预览");
      this.aberration = drawBitmapAdjustments(
        context,
        image,
        { ...values, lensBlur: undefined },
        { gpuEffects: true, detail: { scale } },
      );
      this.retouch.invalidate();
      this.baseKey = key;
      this.source = image;
    }
    const output = hasActiveLensBlur(values.lensBlur)
      ? this.blur.render(this.base, values.lensBlur!, { lensBlurInteractive: interactive })
      : this.base;
    this.output = this.retouch.render(output, values, !hasActiveLensBlur(values.lensBlur));
    return { canvas: this.output, revision: ++this.revision, aberration: this.aberration };
  }
  dispose() {
    this.retouch.dispose();
    this.blur.dispose();
    disposeBitmapEffects(this.base);
    this.source = undefined;
    this.baseKey = undefined;
  }
}
