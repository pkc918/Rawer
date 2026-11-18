/** Normalized coordinates in the oriented, lens-corrected image, before cropping. */
export type CropRect = { x: number; y: number; width: number; height: number };
export type CropSettings = CropRect & {
  angle: number;
  aspect: number | null;
  locked: boolean;
};
export const defaultCrop: Readonly<CropSettings> = Object.freeze({
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  angle: 0,
  aspect: null,
  locked: false,
});
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Crop angles use -180..180 internally; the dial exposes the same turn as 0..360. */
export function normalizeCropAngle(angle: number) {
  const turn = ((angle % 360) + 360) % 360;
  return turn > 180 ? turn - 360 : turn;
}
export function dialAngle(angle: number) {
  const normalized = normalizeCropAngle(angle);
  return normalized < 0 ? normalized + 360 : normalized;
}
export function cropAngleFromDial(angle: number) {
  return normalizeCropAngle(angle);
}
export function resolveCrop(value?: CropSettings): CropSettings {
  return { ...defaultCrop, ...value };
}
export function validateCrop(value: CropSettings) {
  if (
    ![value.x, value.y, value.width, value.height, value.angle].every(Number.isFinite) ||
    value.x < 0 ||
    value.y < 0 ||
    value.width <= 0 ||
    value.height <= 0 ||
    value.x + value.width > 1 + 1e-7 ||
    value.y + value.height > 1 + 1e-7 ||
    Math.abs(value.angle) > 180 ||
    typeof value.locked !== "boolean" ||
    (value.aspect !== null && (!Number.isFinite(value.aspect) || value.aspect <= 0))
  )
    throw new Error("裁剪参数无效");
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

/** A preset is a pixel aspect ratio, so normalization must include source aspect. */
export function setCropAspect(
  base: CropSettings,
  aspect: number | null,
  imageAspect: number,
): CropSettings {
  if (aspect === null) return { ...base, aspect: null, locked: false };
  const ratio = aspect / imageAspect;
  const width = Math.sqrt(base.width * base.height * ratio),
    height = width / ratio;
  return fitCropRotation(
    {
      ...base,
      x: base.x + (base.width - width) / 2,
      y: base.y + (base.height - height) / 2,
      width,
      height,
      aspect,
      locked: true,
    },
    base.angle,
    imageAspect,
  );
}

/** Apply framing last, after all full-image adjustments. The source is immutable. */
export function cropCanvas(source: HTMLCanvasElement, value?: CropSettings): HTMLCanvasElement {
  if (!hasCrop(value)) return source;
  const crop = resolveCrop(value);
  validateCrop(crop);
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

export function rotateCropPoint(
  point: { x: number; y: number },
  angle: number,
  imageAspect: number,
) {
  const rad = (angle * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  const x = (point.x - 0.5) * imageAspect,
    y = point.y - 0.5;
  return { x: 0.5 + (c * x - s * y) / imageAspect, y: 0.5 + s * x + c * y };
}
export function cropFitsImage(value: CropSettings, imageAspect: number) {
  return [value.x, value.x + value.width].every((x) =>
    [value.y, value.y + value.height].every((y) => {
      const p = rotateCropPoint({ x, y }, -value.angle, imageAspect);
      return p.x >= -1e-8 && p.x <= 1 + 1e-8 && p.y >= -1e-8 && p.y <= 1 + 1e-8;
    }),
  );
}
/** Uniformly contract about the image center until every output corner has source pixels. */
export function fitCropRotation(
  base: CropSettings,
  angle: number,
  imageAspect: number,
): CropSettings {
  const next = { ...base, angle: normalizeCropAngle(angle) };
  let factor = 1;
  for (const x of [next.x, next.x + next.width])
    for (const y of [next.y, next.y + next.height]) {
      const p = rotateCropPoint({ x, y }, -next.angle, imageAspect);
      factor = Math.min(
        factor,
        0.5 / Math.max(1e-20, Math.abs(x - 0.5)),
        0.5 / Math.max(1e-20, Math.abs(y - 0.5)),
        0.5 / Math.max(1e-20, Math.abs(p.x - 0.5)),
        0.5 / Math.max(1e-20, Math.abs(p.y - 0.5)),
      );
    }
  return {
    ...next,
    x: 0.5 + (next.x - 0.5) * factor,
    y: 0.5 + (next.y - 0.5) * factor,
    width: next.width * factor,
    height: next.height * factor,
  };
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
