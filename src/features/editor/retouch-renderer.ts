import type { PhotoAdjustments } from "@/features/projects/types";
import { hasActiveLensBlur } from "./lens-blur";
import { retouchStrokes, type RetouchStroke } from "./retouch";

type StrokeMask = {
  left: number;
  top: number;
  width: number;
  height: number;
  coverage: Uint8Array;
  /** Triples of scanline base index, inclusive start, and exclusive end. */
  runs: Uint32Array;
  stride: number;
  length: number;
};

function prepareStroke(width: number, height: number, stroke: RetouchStroke): StrokeMask {
  const radius = Math.max(1, stroke.radius * Math.min(width, height));
  const points = stroke.points.map(({ x, y }) => ({ x: x * (width - 1), y: y * (height - 1) }));
  const left = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x)) - radius - 1));
  const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)) - radius - 1));
  const right = Math.min(width, Math.ceil(Math.max(...points.map((p) => p.x)) + radius + 2));
  const bottom = Math.min(height, Math.ceil(Math.max(...points.map((p) => p.y)) + radius + 2));
  const w = right - left;
  const h = bottom - top;
  const coverage = new Uint8Array(w * h);
  const radiusSquared = radius * radius;
  const feather = Math.max(0.5, radius * stroke.feather);
  const coreSquared = Math.max(0, radius - feather) ** 2;
  const falloff = 255 / feather;

  function stamp(x: number, y: number) {
    const lastRow = Math.min(bottom - 1, Math.floor(y + radius));
    for (let row = Math.max(top, Math.ceil(y - radius)); row <= lastRow; row++) {
      const dy = row - y;
      const dySquared = dy * dy;
      const span = Math.sqrt(Math.max(0, radiusSquared - dySquared));
      const firstColumn = Math.max(left, Math.ceil(x - span));
      const lastColumn = Math.min(right - 1, Math.floor(x + span));
      const rowIndex = (row - top) * w - left;
      for (let col = firstColumn; col <= lastColumn; col++) {
        const index = rowIndex + col;
        if (coverage[index] === 255) continue;
        const dx = col - x;
        const squared = dx * dx + dySquared;
        const amount =
          squared <= coreSquared ? 255 : Math.round((radius - Math.sqrt(squared)) * falloff);
        if (amount > coverage[index]) coverage[index] = amount;
      }
    }
  }

  stamp(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (radius * 0.5));
    for (let j = 1; j <= steps; j++) {
      stamp(a.x + ((b.x - a.x) * j) / steps, a.y + ((b.y - a.y) * j) / steps);
    }
  }

  const vertical = w >= h;
  const length = vertical ? h : w;
  const lines = vertical ? w : h;
  const stride = vertical ? w : 1;
  const runs: number[] = [];
  for (let line = 0; line < lines; line++) {
    const base = vertical ? line : line * w;
    for (let pos = 0; pos < length;) {
      if (!coverage[base + pos * stride]) {
        pos++;
        continue;
      }
      const first = pos++;
      while (pos < length && coverage[base + pos * stride]) pos++;
      runs.push(base, first, pos);
    }
  }
  return { left, top, width: w, height: h, coverage, runs: Uint32Array.from(runs), stride, length };
}

type ReadPatch = (x: number, y: number, width: number, height: number) => ImageData;

function renderStroke(
  context: CanvasRenderingContext2D,
  stroke: RetouchStroke,
  mask: StrokeMask,
  read: ReadPatch,
) {
  const { width, height } = context.canvas;
  const { left, top, width: w, height: h, coverage, runs, stride, length } = mask;
  const pixels = read(left, top, w, h);
  const data = pixels.data;
  const sourceX = Math.round((stroke.offset?.x ?? 0) * (width - 1));
  const sourceY = Math.round((stroke.offset?.y ?? 0) * (height - 1));
  const source = stroke.offset ? read(left + sourceX, top + sourceY, w, h).data : undefined;
  const opacity = stroke.opacity / 255;
  const heal = stroke.mode === "heal";
  for (let run = 0; run < runs.length; run += 3) {
    const start = runs[run];
    const first = runs[run + 1];
    const end = runs[run + 2];
    const before = first > 0 ? first - 1 : end;
    const after = end < length ? end : before;
    if (before >= length) continue;
    const a = (start + before * stride) * 4;
    const b = (start + after * stride) * 4;
    const step = after === before ? 0 : 1 / (after - before);
    const blendSource = heal && source && source[a + 3] && source[b + 3];
    for (let k = first; k < end; k++) {
      const pixel = start + k * stride;
      const index = pixel * 4;
      if (!data[index + 3] || (source && !source[index + 3])) continue;
      const mix = coverage[pixel] * opacity;
      const t = (k - before) * step;
      for (let channel = 0; channel < 3; channel++) {
        const original = data[index + channel];
        let replacement = data[a + channel] * (1 - t) + data[b + channel] * t;
        if (source) {
          replacement = blendSource
            ? source[index + channel] +
              replacement -
              (source[a + channel] * (1 - t) + source[b + channel] * t)
            : source[index + channel];
        }
        data[index + channel] = original + (replacement - original) * mix;
      }
    }
  }
  context.putImageData(pixels, left, top);
}

export function renderRetouch(
  context: CanvasRenderingContext2D,
  strokes: readonly RetouchStroke[],
) {
  const { width, height } = context.canvas;
  const read: ReadPatch = (x, y, width, height) => context.getImageData(x, y, width, height);
  for (const stroke of strokes) {
    if (stroke.opacity > 0)
      renderStroke(context, stroke, prepareStroke(width, height, stroke), read);
  }
}

const maskCacheLimit = 32 * 1024 * 1024;

const maskBytes = (mask: StrokeMask) => mask.coverage.byteLength + mask.runs.byteLength;

/** Keep display copies GPU-backed and read only the regions a stroke can touch. */
export class RetouchPreview {
  private canvas?: HTMLCanvasElement;
  private scratch?: HTMLCanvasElement;
  private cachedStrokes: string[] = [];
  private cachedSource?: HTMLCanvasElement;
  private cachedBlur?: string;
  private masks = new Map<string, StrokeMask>();
  private maskCacheBytes = 0;

  get estimatedBytes() {
    const bytes = (canvas?: HTMLCanvasElement) => (canvas ? canvas.width * canvas.height * 4 : 0);
    return bytes(this.canvas) + bytes(this.scratch) + this.maskCacheBytes;
  }

  dispose() {
    this.canvas = this.scratch = undefined;
    this.masks.clear();
    this.maskCacheBytes = 0;
    this.invalidate();
  }

  invalidate() {
    this.cachedStrokes = [];
    this.cachedSource = undefined;
    this.cachedBlur = undefined;
  }

  owns(canvas: HTMLCanvasElement) {
    return this.canvas === canvas;
  }

  private maskFor(signature: string, source: HTMLCanvasElement, stroke: RetouchStroke) {
    const key = `${source.width}×${source.height}:${signature}`;
    const cached = this.masks.get(key);
    if (cached) {
      this.masks.delete(key);
      this.masks.set(key, cached);
      return cached;
    }
    const mask = prepareStroke(source.width, source.height, stroke);
    const size = maskBytes(mask);
    if (size > maskCacheLimit) return mask;
    for (const [oldest, entry] of this.masks) {
      if (this.maskCacheBytes + size <= maskCacheLimit) break;
      this.masks.delete(oldest);
      this.maskCacheBytes -= maskBytes(entry);
    }
    this.masks.set(key, mask);
    this.maskCacheBytes += size;
    return mask;
  }

  render(source: HTMLCanvasElement, values: PhotoAdjustments) {
    const strokes = retouchStrokes(values);
    if (!strokes.length) {
      if (this.canvas) this.dispose();
      return source;
    }
    const signature = strokes.map((stroke) => JSON.stringify(stroke));
    const blur = hasActiveLensBlur(values.lensBlur) ? JSON.stringify(values.lensBlur) : undefined;
    const canAppend =
      this.cachedSource === source &&
      this.cachedBlur === blur &&
      this.cachedStrokes.length > 0 &&
      this.cachedStrokes.every((stroke, index) => stroke === signature[index]);
    const canvas = (this.canvas ??= document.createElement("canvas"));
    if (canAppend && this.cachedStrokes.length === strokes.length) return canvas;
    if (canvas.width !== source.width) canvas.width = source.width;
    if (canvas.height !== source.height) canvas.height = source.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法生成移去预览");
    if (!canAppend) {
      context.globalCompositeOperation = "copy";
      context.drawImage(source, 0, 0);
    }
    const scratch = (this.scratch ??= document.createElement("canvas"));
    const patch = scratch.getContext("2d", { willReadFrequently: true });
    if (!patch) throw new Error("无法读取移去预览区域");
    const read: ReadPatch = (x, y, width, height) => {
      if (scratch.width !== width) scratch.width = width;
      if (scratch.height !== height) scratch.height = height;
      patch.clearRect(0, 0, width, height);
      patch.drawImage(canvas, x, y, width, height, 0, 0, width, height);
      return patch.getImageData(0, 0, width, height);
    };
    for (let i = canAppend ? this.cachedStrokes.length : 0; i < strokes.length; i++) {
      const stroke = strokes[i];
      if (stroke.opacity > 0)
        renderStroke(context, stroke, this.maskFor(signature[i], source, stroke), read);
    }
    // A long diagonal can leave a large readback surface behind after the edit.
    if (scratch.width * scratch.height > 4 * 1024 * 1024) {
      scratch.width = 1;
      scratch.height = 1;
    }
    this.cachedStrokes = signature;
    this.cachedSource = source;
    this.cachedBlur = blur;
    return canvas;
  }
}
