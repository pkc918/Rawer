import type { PhotoAdjustments } from "@/features/projects/types";
import { retouchStrokes, type RetouchStroke } from "./retouch";

function renderStroke(context: CanvasRenderingContext2D, stroke: RetouchStroke) {
  const { width, height } = context.canvas;
  const r = Math.max(1, stroke.radius * Math.min(width, height));
  const points = stroke.points.map(({ x, y }) => ({ x: x * (width - 1), y: y * (height - 1) }));
  const left = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x)) - r - 1));
  const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)) - r - 1));
  const right = Math.min(width, Math.ceil(Math.max(...points.map((p) => p.x)) + r + 2));
  const bottom = Math.min(height, Math.ceil(Math.max(...points.map((p) => p.y)) + r + 2));
  const w = right - left;
  const h = bottom - top;
  const mask = new Uint8Array(w * h);
  function stamp(x: number, y: number) {
    for (let row = Math.max(top, Math.ceil(y - r)); row <= Math.min(bottom - 1, y + r); row++) {
      for (let col = Math.max(left, Math.ceil(x - r)); col <= Math.min(right - 1, x + r); col++) {
        const distance = Math.hypot(col - x, row - y);
        if (distance >= r) continue;
        const index = (row - top) * w + col - left;
        const amount = Math.min(1, (r - distance) / Math.max(0.5, r * stroke.feather));
        mask[index] = Math.max(mask[index], Math.round(amount * 255));
      }
    }
  }
  stamp(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r * 0.5));
    for (let j = 1; j <= steps; j++) {
      stamp(a.x + ((b.x - a.x) * j) / steps, a.y + ((b.y - a.y) * j) / steps);
    }
  }

  const pixels = context.getImageData(left, top, w, h);
  const sourceX = Math.round((stroke.offset?.x ?? 0) * (width - 1));
  const sourceY = Math.round((stroke.offset?.y ?? 0) * (height - 1));
  const source = stroke.offset
    ? context.getImageData(left + sourceX, top + sourceY, w, h).data
    : undefined;
  const vertical = w >= h;
  const length = vertical ? h : w;
  const lines = vertical ? w : h;
  const stride = vertical ? w : 1;
  for (let line = 0; line < lines; line++) {
    const start = vertical ? line : line * w;
    let pos = 0;
    while (pos < length) {
      if (!mask[start + pos * stride]) {
        pos++;
        continue;
      }
      const first = pos;
      do {
        pos++;
      } while (pos < length && mask[start + pos * stride]);
      const before = first > 0 ? first - 1 : pos;
      const after = pos < length ? pos : before;
      if (before >= length) continue;
      const a = (start + before * stride) * 4;
      const b = (start + after * stride) * 4;
      for (let k = first; k < pos; k++) {
        const pixel = start + k * stride;
        const index = pixel * 4;
        const mix = (mask[pixel] / 255) * stroke.opacity;
        const t = after === before ? 0 : (k - before) / (after - before);
        if (!pixels.data[index + 3] || (source && !source[index + 3])) continue;
        for (let channel = 0; channel < 3; channel++) {
          const original = pixels.data[index + channel];
          const base = pixels.data[a + channel] * (1 - t) + pixels.data[b + channel] * t;
          let replacement = base;
          if (source) {
            replacement = source[index + channel];
            if (stroke.mode === "heal" && source[a + 3] && source[b + 3])
              replacement += base - (source[a + channel] * (1 - t) + source[b + channel] * t);
          }
          pixels.data[index + channel] = original + (replacement - original) * mix;
        }
      }
    }
  }
  context.putImageData(pixels, left, top);
}

export function renderRetouch(
  context: CanvasRenderingContext2D,
  strokes: readonly RetouchStroke[],
) {
  for (const stroke of strokes) {
    if (stroke.opacity > 0) renderStroke(context, stroke);
  }
}

/** Keep the developed source intact, and allocate a copy only for edited photos. */
export class RetouchPreview {
  private canvas?: HTMLCanvasElement;
  private cachedStrokes: string[] = [];

  get estimatedBytes() {
    return this.canvas ? this.canvas.width * this.canvas.height * 4 : 0;
  }

  dispose() {
    this.canvas = undefined;
    this.invalidate();
  }

  invalidate() {
    this.cachedStrokes = [];
  }

  owns(canvas: HTMLCanvasElement) {
    return this.canvas === canvas;
  }

  render(source: HTMLCanvasElement, values: PhotoAdjustments, stableSource: boolean) {
    const strokes = retouchStrokes(values);
    if (!strokes.length) {
      this.dispose();
      return source;
    }
    const signature = strokes.map((stroke) => JSON.stringify(stroke));
    const canAppend =
      stableSource &&
      this.cachedStrokes.length > 0 &&
      this.cachedStrokes.every((stroke, index) => stroke === signature[index]);
    const canvas = (this.canvas ??= document.createElement("canvas"));
    if (canAppend && this.cachedStrokes.length === strokes.length) return canvas;
    if (canvas.width !== source.width) canvas.width = source.width;
    if (canvas.height !== source.height) canvas.height = source.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("无法生成移去预览");
    if (!canAppend) {
      context.globalCompositeOperation = "copy";
      context.drawImage(source, 0, 0);
    }
    renderRetouch(context, canAppend ? strokes.slice(this.cachedStrokes.length) : strokes);
    this.cachedStrokes = stableSource ? signature : [];
    return canvas;
  }
}
