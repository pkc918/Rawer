import { applyBitmapLensBlur, type LensBlurSettings } from "./lens-blur";
import { disposeLensBlur, renderLensBlur } from "./lens-blur-renderer";
import type { DetailRenderOptions } from "./raw-preview-renderer";

/** Working resolution is temporary; the presented frame always keeps its dimensions. */
export class LensBlurPreview {
  private work = document.createElement("canvas");
  private presentation = document.createElement("canvas");
  private sources = new Set<HTMLCanvasElement>();
  private gpuFailed = false;
  render(source: HTMLCanvasElement, settings: LensBlurSettings, options: DetailRenderOptions = {}) {
    const interactive = options.lensBlurInteractive;
    const prepare = (limit: number) => {
      const scale = Math.min(1, limit / Math.max(source.width, source.height));
      if (scale === 1 && !this.gpuFailed) return { input: source, geometry: options };
      const width = Math.max(1, Math.round(source.width * scale)),
        height = Math.max(1, Math.round(source.height * scale));
      if (this.work.width !== width) this.work.width = width;
      if (this.work.height !== height) this.work.height = height;
      const context = this.work.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("无法生成镜头模糊预览");
      context.clearRect(0, 0, width, height);
      context.drawImage(source, 0, 0, width, height);
      const sx = width / source.width,
        sy = height / source.height;
      const [fw, fh] = options.fullSize ?? [source.width, source.height],
        [ox, oy] = options.origin ?? [0, 0];
      return {
        input: this.work,
        geometry: {
          ...options,
          fullSize: [fw * sx, fh * sy] as [number, number],
          origin: [ox * sx, oy * sy] as [number, number],
        },
      };
    };
    let working = prepare(interactive ? (this.gpuFailed ? 128 : 640) : Infinity);
    let output: HTMLCanvasElement | undefined;
    if (!this.gpuFailed) {
      this.sources.add(working.input);
      try {
        output = renderLensBlur(working.input, settings, working.geometry);
      } catch {
        this.gpuFailed = true;
        // Never run the full CPU gather on the pointer's interactive path.
        working = prepare(interactive ? 128 : Infinity);
      }
    }
    if (!output) {
      const context = working.input.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("无法生成镜头模糊预览");
      const pixels = context.getImageData(0, 0, working.input.width, working.input.height);
      applyBitmapLensBlur(
        pixels.data,
        working.input.width,
        working.input.height,
        settings,
        working.geometry,
      );
      context.putImageData(pixels, 0, 0);
      output = working.input;
    }
    if (output.width === source.width && output.height === source.height) return output;
    if (this.presentation.width !== source.width) this.presentation.width = source.width;
    if (this.presentation.height !== source.height) this.presentation.height = source.height;
    const context = this.presentation.getContext("2d");
    if (!context) throw new Error("无法显示镜头模糊预览");
    context.clearRect(0, 0, source.width, source.height);
    context.drawImage(output, 0, 0, source.width, source.height);
    return this.presentation;
  }
  dispose() {
    for (const source of this.sources) disposeLensBlur(source);
    this.sources.clear();
  }
}
