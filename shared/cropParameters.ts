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
