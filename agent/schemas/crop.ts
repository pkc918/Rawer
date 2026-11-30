import {
  defaultCrop,
  fitCropRotation,
  isCropSettings,
  setCropAspect,
  type CropSettings,
} from "@rawer/shared";
import { z } from "zod";

const coordinate = z.number().finite().min(0).max(1);
const size = z.number().finite().gt(0).max(1);

export const cropSchema = z
  .object({
    rect: z
      .object({ x: coordinate, y: coordinate, width: size, height: size })
      .strict()
      .refine((rect) => isCropSettings({ ...defaultCrop, ...rect }))
      .optional(),
    aspect: z.number().finite().gt(0).optional(),
    angle: z.number().finite().min(-180).max(180).optional(),
    reset: z.literal(true).optional(),
  })
  .strict()
  .refine(({ rect, aspect, angle, reset }) => {
    const hasEdit = rect !== undefined || aspect !== undefined || angle !== undefined;
    return reset ? !hasEdit : hasEdit;
  });

export function resolveCropCommand(
  command: z.infer<typeof cropSchema>,
  current: CropSettings,
  sourceAspect: number,
): CropSettings {
  if (command.reset) return { ...defaultCrop };
  const { rect, aspect, angle = current.angle } = command;
  const base = rect ? { ...defaultCrop, ...rect, angle } : { ...current, angle };
  const crop =
    aspect !== undefined
      ? setCropAspect(base, aspect, sourceAspect)
      : angle === 0
        ? base
        : fitCropRotation(base, angle, sourceAspect);
  if (!isCropSettings(crop)) throw new Error("Invalid crop geometry");
  return crop;
}
