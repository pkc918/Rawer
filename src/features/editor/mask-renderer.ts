import { rasterizeMask, type MaskCoverage, type MaskViewport } from "./mask-coverage";
import { maskHasEffect, type MaskAdjustments, type MaskSettings, type PhotoMask } from "./masks";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

/** Luminance-dependent coefficients shared with the native export calculation. */
export function maskToneTable({ exposure, shadows, highlights, saturation }: MaskAdjustments) {
  const gain = 2 ** (exposure / 2.2);
  const saturationGain = 1 + saturation / 100;
  const table = new Float32Array(1024 * 2);
  for (let i = 0; i < 1024; i++) {
    const luma = i / 1023;
    const y = clamp(luma * gain);
    const target = clamp(
      y +
        1.4 *
          y *
          (1 - y) *
          ((shadows / 100) * (1 - smooth((y - 0.15) / 0.5)) +
            (highlights / 100) * smooth((y - 0.35) / 0.5)),
    );
    const scale = target >= y ? (y < 1 ? (1 - target) / (1 - y) : 1) : target / y;
    const chromaScale = gain * scale * saturationGain;
    table[i * 2] = chromaScale;
    table[i * 2 + 1] = (target - luma * chromaScale) * 255;
  }
  return table;
}

function applyMask(
  ctx: CanvasRenderingContext2D,
  mask: PhotoMask,
  { left, right, top, bottom, weights }: MaskCoverage,
  table = maskToneTable(mask.adjustments),
) {
  if (!weights.length) return;
  const width = right - left;
  // Limit temporary RGBA readback memory, even during full-resolution exports.
  for (let y = top; y < bottom; y += 128) {
    const height = Math.min(128, bottom - y);
    const pixels = ctx.getImageData(left, y, width, height);
    const data = pixels.data;
    let at = (y - top) * width;
    for (let i = 0; i < data.length; i += 4, at++) {
      const weight = weights[at] / 255;
      if (!weight || !data[i + 3]) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const j = Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * (1023 / 255)) * 2;
      const scale = table[j],
        offset = table[j + 1];
      data[i] = r + (clamp((r * scale + offset) / 255) * 255 - r) * weight;
      data[i + 1] = g + (clamp((g * scale + offset) / 255) * 255 - g) * weight;
      data[i + 2] = b + (clamp((b * scale + offset) / 255) * 255 - b) * weight;
    }
    ctx.putImageData(pixels, left, y);
  }
}

export function renderMasks(ctx: CanvasRenderingContext2D, settings?: MaskSettings) {
  const { width, height } = ctx.canvas;
  for (const mask of settings?.items ?? []) {
    if (!maskHasEffect(mask)) continue;
    const table = maskToneTable(mask.adjustments);
    for (let y = 0; y < height; y += 128) {
      const view: MaskViewport = {
        width,
        height: Math.min(128, height - y),
        origin: [0, y],
        fullSize: [width, height],
      };
      const coverage = rasterizeMask(mask, view);
      coverage.top += y;
      coverage.bottom += y;
      applyMask(ctx, mask, coverage, table);
    }
  }
}

const coverageLimit = 24 * 1024 * 1024;

export class MaskPreview {
  private canvas?: HTMLCanvasElement;
  private source?: HTMLCanvasElement;
  private last?: MaskSettings;
  private viewKey?: string;
  private coverage = new Map<
    PhotoMask["components"],
    { inverted: boolean; result: MaskCoverage }
  >();
  private coverageBytes = 0;

  get estimatedBytes() {
    return (this.canvas ? this.canvas.width * this.canvas.height * 4 : 0) + this.coverageBytes;
  }

  invalidate() {
    this.source = undefined;
    this.last = undefined;
  }

  dispose() {
    this.invalidate();
    if (this.canvas) this.canvas.width = this.canvas.height = 1;
    this.canvas = undefined;
    this.coverage.clear();
    this.coverageBytes = 0;
  }

  owns(canvas: HTMLCanvasElement) {
    return this.canvas === canvas;
  }

  render(
    source: HTMLCanvasElement,
    settings?: MaskSettings,
    region?: Pick<MaskViewport, "origin" | "fullSize">,
    interactive = false,
  ) {
    const active = settings?.items.filter(maskHasEffect);
    if (!active?.length) {
      if (this.canvas) this.dispose();
      return source;
    }
    const scale =
      interactive && !region?.origin
        ? Math.min(
            1,
            1440 / Math.max(source.width, source.height),
            Math.sqrt(2_400_000 / (active.length * source.width * source.height)),
          )
        : 1;
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const view = { width, height, origin: region?.origin, fullSize: region?.fullSize };
    const key = JSON.stringify(view);
    if (key !== this.viewKey) {
      this.coverage.clear();
      this.coverageBytes = 0;
      this.viewKey = key;
      this.invalidate();
    }
    if (this.source === source && this.last === settings && this.canvas) return this.canvas;
    const canvas = (this.canvas ??= document.createElement("canvas"));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("无法生成蒙版预览");
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(source, 0, 0, width, height);
    for (const mask of active) {
      let cached = this.coverage.get(mask.components);
      if (cached && cached.inverted !== mask.inverted) {
        this.coverageBytes -= cached.result.weights.byteLength;
        this.coverage.delete(mask.components);
        cached = undefined;
      }
      const result = cached?.result ?? rasterizeMask(mask, view);
      this.coverage.delete(mask.components);
      if (!cached) this.coverageBytes += result.weights.byteLength;
      this.coverage.set(mask.components, { inverted: mask.inverted, result });
      for (const [components, entry] of this.coverage) {
        if (this.coverageBytes <= coverageLimit) break;
        this.coverage.delete(components);
        this.coverageBytes -= entry.result.weights.byteLength;
      }
      applyMask(ctx, mask, result);
    }
    this.source = source;
    this.last = settings;
    return canvas;
  }
}
