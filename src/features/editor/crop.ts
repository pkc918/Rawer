/** Normalized coordinates in the oriented, lens-corrected image, before cropping. */
import {
  defaultCrop,
  normalizeCropAngle,
  rotateCropPoint,
  validateCrop,
  type CropSettings,
} from "@rawer/shared";
export {
  defaultCrop,
  fitCropRotation,
  normalizeCropAngle,
  rotateCropPoint,
  setCropAspect,
  validateCrop,
  type CropRect,
  type CropSettings,
} from "@rawer/shared";
import type { Point } from "./canvas-viewport";
import {
  geometryMatrix,
  invertGeometry,
  projectGeometry,
  transposePhoto,
  type OrientationAction,
  type GeometrySettings,
  type Matrix,
} from "./geometry";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Keep the same selection when the whole photo turns or flips. */
export function orientCrop(crop: CropSettings, action: OrientationAction): CropSettings {
  const { x, y, width, height } = crop;
  if (action === "flipX" || action === "flipY") {
    return {
      ...crop,
      angle: normalizeCropAngle(-crop.angle),
      x: action === "flipX" ? Math.max(0, 1 - x - width) : x,
      y: action === "flipY" ? Math.max(0, 1 - y - height) : y,
    };
  }
  return {
    ...crop,
    x: action === "right" ? Math.max(0, 1 - y - height) : y,
    y: action === "left" ? Math.max(0, 1 - x - width) : x,
    width: height,
    height: width,
    aspect: crop.aspect === null ? null : 1 / crop.aspect,
  };
}

export function resolveCrop(value?: CropSettings): CropSettings {
  return { ...defaultCrop, ...value };
}
export function sameCrop(a?: CropSettings, b?: CropSettings) {
  const x = resolveCrop(a),
    y = resolveCrop(b);
  return (Object.keys(defaultCrop) as (keyof CropSettings)[]).every((key) => x[key] === y[key]);
}
export function hasCrop(value?: CropSettings) {
  const p = resolveCrop(value);
  return p.x !== 0 || p.y !== 0 || p.width !== 1 || p.height !== 1 || p.angle !== 0;
}

export type CropHandle = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";
/** Delta is measured against the gesture's initial rectangle, never cumulatively. */
function dragCropRect(
  base: CropSettings,
  handle: CropHandle,
  dx: number,
  dy: number,
  imageAspect = 1,
): CropSettings {
  if (handle === "move")
    return {
      ...base,
      x: clamp(base.x + dx, 0, 1 - base.width),
      y: clamp(base.y + dy, 0, 1 - base.height),
    };
  if (base.locked) {
    const ratio = base.aspect ? base.aspect / imageAspect : base.width / base.height;
    const horizontal = handle.includes("e") || handle.includes("w");
    const vertical = handle.includes("n") || handle.includes("s");
    const dw = handle.includes("w") ? -dx : dx;
    const dh = handle.includes("n") ? -dy : dy;
    const cx = base.x + base.width / 2,
      cy = base.y + base.height / 2;
    const maxWidth = handle.includes("w")
      ? base.x + base.width
      : handle.includes("e")
        ? 1 - base.x
        : 2 * Math.min(cx, 1 - cx);
    const maxHeight = handle.includes("n")
      ? base.y + base.height
      : handle.includes("s")
        ? 1 - base.y
        : 2 * Math.min(cy, 1 - cy);
    const delta =
      horizontal && (!vertical || Math.abs(dw) >= Math.abs(dh * ratio)) ? dw : dh * ratio;
    const limit = Math.min(maxWidth, maxHeight * ratio);
    const width = clamp(base.width + delta, Math.min(0.005, limit), limit),
      height = width / ratio;
    return {
      ...base,
      width,
      height,
      x: handle.includes("w")
        ? base.x + base.width - width
        : handle.includes("e")
          ? base.x
          : cx - width / 2,
      y: handle.includes("n")
        ? base.y + base.height - height
        : handle.includes("s")
          ? base.y
          : cy - height / 2,
    };
  }
  let left = base.x,
    top = base.y,
    right = base.x + base.width,
    bottom = base.y + base.height;
  const min = 0.005;
  if (handle.includes("w")) left = clamp(left + dx, 0, right - Math.min(min, base.width));
  if (handle.includes("e")) right = clamp(right + dx, left + Math.min(min, base.width), 1);
  if (handle.includes("n")) top = clamp(top + dy, 0, bottom - Math.min(min, base.height));
  if (handle.includes("s")) bottom = clamp(bottom + dy, top + Math.min(min, base.height), 1);
  return { ...base, x: left, y: top, width: right - left, height: bottom - top };
}

/** Fit the selected aspect inside the part of the transformed photo that has pixels. */
export function constrainGeometryCrop(
  crop: CropSettings,
  inverse: Matrix,
  aspect: number,
): CropSettings {
  const pixels = ({ x, y }: Point) => {
    const point = rotateCropPoint({ x, y }, -crop.angle, aspect);
    const [a, b, c, d, e, f, g, h, i] = inverse;
    const w = g * point.x + h * point.y + i;
    const u = a * point.x + b * point.y + c;
    const v = d * point.x + e * point.y + f;
    return [u, v, w - u, w - v, w - 1e-8];
  };
  const corners = (box: CropSettings): Point[] => [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
  const fits = (box: CropSettings) =>
    corners(box).every((point) => pixels(point).every((n) => n >= -1e-9));
  if (fits(crop)) return crop;

  // Each projective image edge defines a half-plane in crop coordinates.
  function intersection(box: CropSettings) {
    let polygon = corners(box);
    for (let edge = 0; edge < 5 && polygon.length; edge++) {
      const clipped: Point[] = [];
      for (const [index, start] of polygon.entries()) {
        const end = polygon[(index + 1) % polygon.length];
        const a = pixels(start)[edge],
          b = pixels(end)[edge];
        if (a >= 0) clipped.push(start);
        if (a >= 0 !== b >= 0) {
          const t = a / (a - b);
          clipped.push({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
        }
      }
      polygon = clipped;
    }
    return polygon;
  }

  let bounds = crop;
  let polygon = intersection(bounds);
  if (polygon.length < 3) {
    bounds = { ...defaultCrop, angle: crop.angle };
    polygon = intersection(bounds);
  }
  if (polygon.length < 3) return crop;
  const center = polygon.reduce(
    (sum, point) => ({
      x: sum.x + point.x / polygon.length,
      y: sum.y + point.y / polygon.length,
    }),
    { x: 0, y: 0 },
  );
  const boxAt = (factor: number) => ({
    ...crop,
    x: center.x - (crop.width * factor) / 2,
    y: center.y - (crop.height * factor) / 2,
    width: crop.width * factor,
    height: crop.height * factor,
  });
  let low = 0,
    high = 1;
  for (let step = 0; step < 36; step++) {
    const middle = (low + high) / 2;
    const box = boxAt(middle);
    if (
      box.x >= bounds.x &&
      box.y >= bounds.y &&
      box.x + box.width <= bounds.x + bounds.width &&
      box.y + box.height <= bounds.y + bounds.height &&
      cropFitsImage(box, aspect) &&
      fits(box)
    )
      low = middle;
    else high = middle;
  }
  return low < 1e-5 ? crop : boxAt(low * (1 - 1e-7));
}

/** Apply framing last, after all full-image adjustments. The source is immutable. */
export function cropCanvas(
  source: HTMLCanvasElement,
  value?: CropSettings,
  geometry?: GeometrySettings,
  maxDimension = Infinity,
): HTMLCanvasElement {
  const matrix = geometryMatrix(geometry, source.width / source.height);
  if (!matrix && !hasCrop(value)) return source;
  let crop = resolveCrop(value);
  validateCrop(crop);
  const inverse = matrix && invertGeometry(matrix);
  if (inverse) {
    const transposed = transposePhoto(geometry);
    const aspect = transposed ? source.height / source.width : source.width / source.height;
    if (geometry?.constrainCrop) crop = constrainGeometryCrop(crop, inverse, aspect);
    return sampleGeometry(source, crop, inverse, transposed, maxDimension);
  }
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(source.width * crop.width));
  output.height = Math.max(1, Math.round(source.height * crop.height));
  const context = output.getContext("2d");
  if (!context) throw new Error("无法生成裁剪图片");
  context.scale(
    output.width / (source.width * crop.width),
    output.height / (source.height * crop.height),
  );
  context.translate(-source.width * crop.x, -source.height * crop.y);
  context.translate(source.width / 2, source.height / 2);
  context.rotate((crop.angle * Math.PI) / 180);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return output;
}

function sampleGeometry(
  source: HTMLCanvasElement,
  crop: CropSettings,
  inverse: Matrix,
  transposed: boolean,
  maxDimension: number,
) {
  const aspect = transposed ? source.height / source.width : source.width / source.height;
  const scale = Math.min(1, maxDimension / Math.max(source.width, source.height));
  const buffer = document.createElement("canvas");
  const width = (buffer.width = Math.max(1, Math.round(source.width * scale)));
  const height = (buffer.height = Math.max(1, Math.round(source.height * scale)));
  const input = buffer.getContext("2d", { willReadFrequently: true })!;
  input.drawImage(source, 0, 0, width, height);
  const pixels = input.getImageData(0, 0, width, height).data;
  const output = document.createElement("canvas");
  const w = (output.width = Math.max(1, Math.round((transposed ? height : width) * crop.width)));
  const h = (output.height = Math.max(1, Math.round((transposed ? width : height) * crop.height)));
  const context = output.getContext("2d")!;
  const result = context.createImageData(w, h);
  const angle = (-crop.angle * Math.PI) / 180;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  for (let y = 0; y < h; y++) {
    const dy = crop.y + ((y + 0.5) / h) * crop.height - 0.5;
    for (let x = 0; x < w; x++) {
      const dx = crop.x + ((x + 0.5) / w) * crop.width - 0.5;
      const point = projectGeometry(inverse, {
        x: 0.5 + c * dx - (s / aspect) * dy,
        y: 0.5 + s * aspect * dx + c * dy,
      });
      if (!(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)) continue;
      const sx = clamp(point.x * width - 0.5, 0, width - 1);
      const sy = clamp(point.y * height - 0.5, 0, height - 1);
      const x0 = Math.floor(sx),
        y0 = Math.floor(sy);
      const x1 = Math.min(width - 1, x0 + 1),
        y1 = Math.min(height - 1, y0 + 1);
      const tx = sx - x0,
        ty = sy - y0;
      const offset = (y * w + x) * 4;
      for (let channel = 0; channel < 4; channel++) {
        const top =
          pixels[(y0 * width + x0) * 4 + channel] * (1 - tx) +
          pixels[(y0 * width + x1) * 4 + channel] * tx;
        const bottom =
          pixels[(y1 * width + x0) * 4 + channel] * (1 - tx) +
          pixels[(y1 * width + x1) * 4 + channel] * tx;
        result.data[offset + channel] = top * (1 - ty) + bottom * ty;
      }
    }
  }
  context.putImageData(result, 0, 0);
  return output;
}

export function cropFitsImage(value: CropSettings, imageAspect: number) {
  return [value.x, value.x + value.width].every((x) =>
    [value.y, value.y + value.height].every((y) => {
      const p = rotateCropPoint({ x, y }, -value.angle, imageAspect);
      return p.x >= -1e-8 && p.x <= 1 + 1e-8 && p.y >= -1e-8 && p.y <= 1 + 1e-8;
    }),
  );
}
export function dragCrop(
  base: CropSettings,
  handle: CropHandle,
  dx: number,
  dy: number,
  imageAspect = 1,
): CropSettings {
  if (handle === "move") return moveCrop(base, dx, dy, imageAspect);
  const candidate = dragCropRect(base, handle, dx, dy, imageAspect);
  if (cropFitsImage(candidate, imageAspect)) return candidate;
  let lo = 0,
    hi = 1;
  const interpolate = (t: number) => ({
    ...base,
    x: base.x + (candidate.x - base.x) * t,
    y: base.y + (candidate.y - base.y) * t,
    width: base.width + (candidate.width - base.width) * t,
    height: base.height + (candidate.height - base.height) * t,
  });
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (cropFitsImage(interpolate(mid), imageAspect)) lo = mid;
    else hi = mid;
  }
  return interpolate(lo);
}

function translateCropAxis(
  base: CropSettings,
  axis: "x" | "y",
  delta: number,
  imageAspect: number,
) {
  if (!delta) return base;
  const candidate = { ...base, [axis]: base[axis] + delta };
  if (cropFitsImage(candidate, imageAspect)) return candidate;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const next = { ...base, [axis]: base[axis] + delta * mid };
    if (cropFitsImage(next, imageAspect)) lo = mid;
    else hi = mid;
  }
  return { ...base, [axis]: base[axis] + delta * lo };
}

/** Slide along the rotated image bounds instead of shrinking both axes together. */
function moveCrop(base: CropSettings, dx: number, dy: number, imageAspect: number) {
  const targetX = clamp(base.x + dx, 0, 1 - base.width);
  const targetY = clamp(base.y + dy, 0, 1 - base.height);
  const axes: ("x" | "y")[] = Math.abs(dx) >= Math.abs(dy) ? ["x", "y", "x"] : ["y", "x", "y"];
  let next = base;
  for (const axis of axes) {
    const target = axis === "x" ? targetX : targetY;
    next = translateCropAxis(next, axis, target - next[axis], imageAspect);
  }
  return next;
}
/** Choose the nearest horizontal/vertical direction so a vertical line also works. */
export function straightenAngle(
  from: { x: number; y: number },
  to: { x: number; y: number },
  imageAspect: number,
) {
  const direction = (Math.atan2(to.y - from.y, (to.x - from.x) * imageAspect) * 180) / Math.PI;
  return -(((((direction + 225) % 90) + 90) % 90) - 45);
}
