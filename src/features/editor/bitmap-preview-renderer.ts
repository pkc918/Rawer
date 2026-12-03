import { MaskPreview } from "./mask-renderer";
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
  private masks = new MaskPreview();
  private maskSourceKey?: string;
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
      masks: undefined,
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
      this.masks.invalidate();
      this.baseKey = key;
      this.source = image;
    }
    const output = hasActiveLensBlur(values.lensBlur)
      ? this.blur.render(this.base, values.lensBlur!, { lensBlurInteractive: interactive })
      : this.base;
    const retouched = this.retouch.render(output, values);
    if (values.masks?.items.length) {
      const key = JSON.stringify([values.lensBlur, values.retouch, values.blemishes, interactive]);
      if (key !== this.maskSourceKey) this.masks.invalidate();
      this.maskSourceKey = key;
    }
    this.output = this.masks.render(retouched, values.masks, undefined, interactive);
    return {
      canvas: this.output,
      ...(retouched !== this.output ? { maskSource: retouched } : {}),
      revision: ++this.revision,
      aberration: this.aberration,
      ...(width !== this.output.width || height !== this.output.height
        ? { imageSize: { width, height } }
        : {}),
    };
  }
  dispose() {
    this.retouch.dispose();
    this.masks.dispose();
    this.blur.dispose();
    disposeBitmapEffects(this.base);
    this.source = undefined;
    this.baseKey = undefined;
  }
}
