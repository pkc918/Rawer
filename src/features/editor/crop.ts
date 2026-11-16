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
): CropSettings {
  if (handle === "move")
    return {
      ...base,
      x: clamp(base.x + dx, 0, 1 - base.width),
      y: clamp(base.y + dy, 0, 1 - base.height),
    };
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
