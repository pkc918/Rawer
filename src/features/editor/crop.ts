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
    Math.abs(value.angle) > 45 ||
    typeof value.locked !== "boolean" ||
    (value.aspect !== null &&
      (!Number.isFinite(value.aspect) || value.aspect <= 0 || value.aspect > 100))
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
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** Delta is measured against the gesture's initial rectangle, never cumulatively. */
export function dragCrop(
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
  const width = Math.min(base.width, base.height * ratio),
    height = width / ratio;
  return {
    ...base,
    x: base.x + (base.width - width) / 2,
    y: base.y + (base.height - height) / 2,
    width,
    height,
    aspect,
    locked: true,
  };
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
  context.drawImage(
    source,
    source.width * crop.x,
    source.height * crop.y,
    source.width * crop.width,
    source.height * crop.height,
    0,
    0,
    output.width,
    output.height,
  );
  return output;
}
