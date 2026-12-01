import type { OrientationAction } from "./geometryParameters.ts";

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

export function isCropSettings(value: unknown): value is CropSettings {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).sort().join() !== "angle,aspect,height,locked,width,x,y"
  )
    return false;
  try {
    validateCrop(value as CropSettings);
    return true;
  } catch {
    return false;
  }
}

/** Crop angles use -180..180 internally. */
export function normalizeCropAngle(angle: number) {
  const turn = ((angle % 360) + 360) % 360;
  return turn > 180 ? turn - 360 : turn;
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

/** Choose the closest horizontal or vertical direction. */
export function straightenAngle(
  from: { x: number; y: number },
  to: { x: number; y: number },
  imageAspect: number,
) {
  const direction = (Math.atan2(to.y - from.y, (to.x - from.x) * imageAspect) * 180) / Math.PI;
  return -(((((direction + 225) % 90) + 90) % 90) - 45);
}
