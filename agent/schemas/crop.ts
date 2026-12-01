import {
  defaultCrop,
  fitCropRotation,
  isCropSettings,
  setCropAspect,
  type CropSettings,
} from "@rawer/shared";
import { z } from "zod";

const coordinate = z.number().min(0).max(1);
const size = z.number().gt(0).max(1);
const point = z.object({ x: coordinate, y: coordinate }).strict();
export const cropGuideSchema = z
  .object({ start: point, end: point })
  .strict()
  .refine(({ start, end }) => Math.hypot(end.x - start.x, end.y - start.y) >= 0.015);

export const cropSchema = z
  .object({
    rect: z
      .object({ x: coordinate, y: coordinate, width: size, height: size })
      .strict()
      .refine((rect) => isCropSettings({ ...defaultCrop, ...rect }))
      .optional(),
    aspect: z.union([z.number().gt(0), z.enum(["original", "free"])]).optional(),
    angle: z.number().min(-180).max(180).optional(),
    straighten: cropGuideSchema.optional(),
    locked: z.boolean().optional(),
    swapAspect: z.literal(true).optional(),
    reset: z.literal(true).optional(),
  })
  .strict()
  .refine(({ reset, angle, straighten, aspect, swapAspect, ...rest }) => {
    const edit = [aspect, angle, straighten, swapAspect, rest.rect, rest.locked].some(
      (value) => value !== undefined,
    );
    return reset
      ? !edit
      : edit && !(angle !== undefined && straighten) && !(aspect !== undefined && swapAspect);
  });

export function resolveCropCommand(
  command: Omit<z.infer<typeof cropSchema>, "straighten">,
  current: CropSettings,
  imageAspect: number,
): CropSettings {
  const { rect, reset, swapAspect, locked, angle = current.angle } = command;
  if (reset) return { ...defaultCrop };
  let next = rect ? { ...defaultCrop, ...rect, angle } : { ...current, angle };
  const aspect = swapAspect
    ? 1 / (next.aspect ?? (next.width * imageAspect) / next.height)
    : command.aspect === "original"
      ? imageAspect
      : command.aspect === "free"
        ? null
        : command.aspect;
  if (aspect !== undefined) next = setCropAspect(next, aspect, imageAspect);
  if (angle !== 0 && (rect || command.angle !== undefined) && typeof aspect !== "number")
    next = fitCropRotation(next, angle, imageAspect);
  if (locked !== undefined) {
    next = {
      ...next,
      locked,
      aspect: locked ? (next.aspect ?? (next.width * imageAspect) / next.height) : null,
    };
  }
  if (!isCropSettings(next)) throw new Error("Invalid crop settings");
  return next;
}
