import type { MaskComponent, PhotoMask } from "./masks";
import { decodeMaskField } from "./mask-field";

export type MaskViewport = {
  width: number;
  height: number;
  origin?: [number, number];
  fullSize?: [number, number];
};
type Bounds = { left: number; top: number; right: number; bottom: number };
export type MaskCoverage = Bounds & { weights: Uint8Array };
type Raster = Bounds & { draw: (weights: Uint8Array, bounds: Bounds) => void };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};
const feathered = (distance: number, feather: number) =>
  feather ? smooth((1 - distance) / feather) : Number(distance <= 1);

function rangeTransfer(min: number, max: number, feather: number) {
  const table = new Uint8Array(256);
  for (let value = 0; value < 256; value++) {
    const normalized = value / 255;
    let coverage: number;
    if (!feather) coverage = Number(normalized >= min && normalized <= max);
    else {
      const low = min === 0 ? 1 : smooth((normalized - min + feather) / feather);
      const high = max === 1 ? 1 : smooth((max + feather - normalized) / feather);
      coverage = Math.min(low, high);
    }
    table[value] = Math.round(255 * coverage);
  }
  return table;
}

function prepare(shape: MaskComponent, view: MaskViewport): Raster {
  const [w, h] = view.fullSize ?? [view.width, view.height];
  const [ox, oy] = view.origin ?? [0, 0];
  const short = Math.min(w, h);
  const box = (x0: number, y0: number, x1: number, y1: number): Bounds => ({
    left: Math.min(view.width, Math.max(0, Math.floor(x0))),
    top: Math.min(view.height, Math.max(0, Math.floor(y0))),
    right: Math.max(0, Math.min(view.width, Math.ceil(x1))),
    bottom: Math.max(0, Math.min(view.height, Math.ceil(y1))),
  });
  const paint = (
    rect: Bounds,
    out: Uint8Array,
    bounds: Bounds,
    sample: (x: number, y: number) => number,
  ) => {
    const stride = bounds.right - bounds.left;
    for (let y = Math.max(rect.top, bounds.top); y < Math.min(rect.bottom, bounds.bottom); y++) {
      let i = (y - bounds.top) * stride + Math.max(rect.left, bounds.left) - bounds.left;
      for (
        let x = Math.max(rect.left, bounds.left);
        x < Math.min(rect.right, bounds.right);
        x++, i++
      ) {
        if (out[i] === 255) continue;
        const coverage = Math.round(255 * sample(x + 0.5, y + 0.5));
        if (coverage > out[i]) out[i] = coverage;
      }
    }
  };

  if (shape.kind === "range" || shape.kind === "smart") {
    const bounds = box(0, 0, view.width, view.height);
    const { width: fieldWidth, height: fieldHeight } = shape.field;
    let source = decodeMaskField(shape.field);
    const table =
      shape.kind === "range" ? rangeTransfer(shape.min, shape.max, shape.feather) : undefined;
    if (table) {
      const mapped = new Uint8Array(source.length);
      for (let i = 0; i < source.length; i++) mapped[i] = table[source[i]];
      source = mapped;
    }
    // Project once per axis instead of resolving normalized coordinates for every pixel.
    const left = new Int32Array(view.width);
    const right = new Int32Array(view.width);
    const leftMix = new Float32Array(view.width);
    const rightMix = new Float32Array(view.width);
    for (let x = 0; x < view.width; x++) {
      const fx = Math.min(fieldWidth - 1, Math.max(0, ((x + 0.5 + ox) / w) * fieldWidth - 0.5));
      const column = Math.floor(fx);
      left[x] = column;
      right[x] = Math.min(column + 1, fieldWidth - 1);
      rightMix[x] = fx - column;
      leftMix[x] = 1 - rightMix[x];
    }
    return {
      ...bounds,
      draw(out, target) {
        const x0 = Math.max(bounds.left, target.left);
        const x1 = Math.min(bounds.right, target.right);
        const y0 = Math.max(bounds.top, target.top);
        const y1 = Math.min(bounds.bottom, target.bottom);
        if (x0 >= x1 || y0 >= y1) return;
        const stride = target.right - target.left;
        for (let y = y0; y < y1; y++) {
          const fy = Math.min(
            fieldHeight - 1,
            Math.max(0, ((y + 0.5 + oy) / h) * fieldHeight - 0.5),
          );
          const top = Math.floor(fy);
          const bottom = Math.min(top + 1, fieldHeight - 1);
          const rowMix = fy - top;
          const rowBase = 1 - rowMix;
          const topBase = top * fieldWidth;
          const bottomBase = bottom * fieldWidth;
          let index = (y - target.top) * stride + x0 - target.left;
          for (let x = x0; x < x1; x++, index++) {
            if (out[index] === 255) continue;
            const l = left[x];
            const r = right[x];
            const targetMix = leftMix[x];
            const dx = rightMix[x];
            const near = source[topBase + l] * targetMix + source[topBase + r] * dx;
            const far = source[bottomBase + l] * targetMix + source[bottomBase + r] * dx;
            const coverage = Math.round(near * rowBase + far * rowMix);
            if (coverage > out[index]) out[index] = coverage;
          }
        }
      },
    };
  }

  if (shape.kind === "brush") {
    const radius = shape.radius * short;
    const points = shape.points.map(({ x, y }) => ({ x: x * w - ox, y: y * h - oy }));
    let bounds = box(Infinity, Infinity, -Infinity, -Infinity);
    for (const { x, y } of points) {
      const p = box(x - radius, y - radius, x + radius, y + radius);
      bounds = union(bounds, p);
    }
    const segments = points.map((b, i) => {
      const a = points[Math.max(0, i - 1)];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return {
        a,
        dx,
        dy,
        length2: dx * dx + dy * dy,
        rect: box(
          Math.min(a.x, b.x) - radius,
          Math.min(a.y, b.y) - radius,
          Math.max(a.x, b.x) + radius,
          Math.max(a.y, b.y) + radius,
        ),
      };
    });
    return {
      ...bounds,
      draw(out, target) {
        for (const { a, dx, dy, length2, rect } of segments) {
          paint(rect, out, target, (x, y) => {
            const px = x - a.x,
              py = y - a.y;
            const t = length2 ? clamp((px * dx + py * dy) / length2) : 0;
            const rx = px - t * dx,
              ry = py - t * dy;
            const d2 = (rx * rx + ry * ry) / (radius * radius);
            return d2 >= 1 ? 0 : feathered(Math.sqrt(d2), shape.feather);
          });
        }
      },
    };
  }

  const ax = shape.start.x * w - ox,
    ay = shape.start.y * h - oy;
  const bx = shape.end.x * w - ox,
    by = shape.end.y * h - oy;
  const dx = bx - ax,
    dy = by - ay;
  if (shape.kind === "linear") {
    const bounds = box(0, 0, view.width, view.height);
    const length2 = dx * dx + dy * dy;
    return {
      ...bounds,
      draw(out, target) {
        if (length2)
          paint(
            bounds,
            out,
            target,
            (x, y) => 1 - smooth(((x - ax) * dx + (y - ay) * dy) / length2),
          );
      },
    };
  }

  const cx = (ax + bx) / 2,
    cy = (ay + by) / 2;
  const rx = Math.max(0.002 * short, Math.abs(dx) / 2);
  const ry = Math.max(0.002 * short, Math.abs(dy) / 2);
  const bounds = box(cx - rx, cy - ry, cx + rx, cy + ry);
  return {
    ...bounds,
    draw(out, target) {
      paint(bounds, out, target, (x, y) => {
        const u = (x - cx) / rx,
          v = (y - cy) / ry;
        return feathered(Math.sqrt(u * u + v * v), shape.feather);
      });
    },
  };
}

function union(a: Bounds, b: Bounds): Bounds {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  };
}

export function rasterizeMask(
  mask: Pick<PhotoMask, "components" | "inverted">,
  view: MaskViewport,
): MaskCoverage {
  const shapes = mask.components.map((shape) => ({
    operation: shape.operation,
    raster: prepare(shape, view),
  }));
  const bounds = mask.inverted
    ? { left: 0, top: 0, right: view.width, bottom: view.height }
    : shapes
        .filter(({ operation }) => operation === "add")
        .reduce((rect, { raster }) => union(rect, raster), {
          left: view.width,
          top: view.height,
          right: 0,
          bottom: 0,
        });
  const width = Math.max(0, bounds.right - bounds.left),
    height = Math.max(0, bounds.bottom - bounds.top);
  const weights = new Uint8Array(width * height);
  if (!weights.length) return { ...bounds, weights };
  for (const { operation, raster } of shapes) {
    if (operation === "add") {
      raster.draw(weights, bounds);
    } else if (operation === "intersect") {
      const scratch = new Uint8Array(weights.length);
      raster.draw(scratch, bounds);
      for (let i = 0; i < weights.length; i++) weights[i] = Math.min(weights[i], scratch[i]);
    } else {
      const overlap = {
        left: Math.max(bounds.left, raster.left),
        top: Math.max(bounds.top, raster.top),
        right: Math.min(bounds.right, raster.right),
        bottom: Math.min(bounds.bottom, raster.bottom),
      };
      const span = overlap.right - overlap.left;
      if (span <= 0 || overlap.top >= overlap.bottom) continue;
      const scratch = new Uint8Array(span * (overlap.bottom - overlap.top));
      raster.draw(scratch, overlap);
      let source = 0;
      for (let y = overlap.top; y < overlap.bottom; y++) {
        let target = (y - bounds.top) * width + overlap.left - bounds.left;
        for (let x = 0; x < span; x++, source++, target++)
          if (scratch[source])
            weights[target] = Math.round(weights[target] * (1 - scratch[source] / 255));
      }
    }
  }
  if (mask.inverted) for (let i = 0; i < weights.length; i++) weights[i] = 255 - weights[i];
  return { ...bounds, weights };
}
