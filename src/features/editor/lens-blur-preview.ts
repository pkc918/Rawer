import { applyBitmapLensBlur, type LensBlurSettings } from "./lens-blur";
import { disposeLensBlur, renderLensBlur } from "./lens-blur-renderer";
import type { DetailRenderOptions } from "./raw-preview-renderer";

/** Every frame, including brush interaction, uses the original pixel dimensions. */
export class LensBlurPreview {
  private work = document.createElement("canvas");
  private sources = new Set<HTMLCanvasElement>();
  private gpuFailed = false;
  render(source: HTMLCanvasElement, settings: LensBlurSettings, options: DetailRenderOptions = {}) {
    if (!this.gpuFailed) {
      this.sources.add(source);
      try {
        return renderLensBlur(source, settings, options);
      } catch {
        this.gpuFailed = true;
      }
    }
    // A separate canvas also handles WebGL sources, which cannot expose a 2D
    // context. Never write processed pixels back into the next edit's source.
    if (this.work.width !== source.width) this.work.width = source.width;
    if (this.work.height !== source.height) this.work.height = source.height;
    const context = this.work.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("无法生成镜头模糊预览");
    context.clearRect(0, 0, source.width, source.height);
    context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, source.width, source.height);
    applyBitmapLensBlur(pixels.data, source.width, source.height, settings, options);
    context.putImageData(pixels, 0, 0);
    return this.work;
  }
  dispose() {
    for (const source of this.sources) disposeLensBlur(source);
    this.sources.clear();
  }
}
