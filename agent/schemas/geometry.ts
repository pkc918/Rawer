import {
  defaultGeometry,
  geometryControls,
  geometryMatrix,
  invertGeometry,
  isGeometrySettings,
  manualGeometryKeys,
  orientedAspect,
  projectGeometry,
  rotateCropPoint,
  uprightModes,
  type AgentPhotoSnapshot,
  type GeometryGuide,
  type GeometrySettings,
} from "@rawer/shared";
import { z } from "zod";
import { cropGuideSchema } from "./crop.ts";

const manual = Object.fromEntries(
  manualGeometryKeys.map((key) => {
    const { min, max } = geometryControls[key];
    return [key, z.number().min(min).max(max).optional()];
  }),
) as Record<(typeof manualGeometryKeys)[number], z.ZodOptional<z.ZodNumber>>;

export const geometrySchema = z
  .object({
    ...manual,
    upright: z.enum(uprightModes).optional(),
    guides: z
      .array(cropGuideSchema)
      .max(4)
      .refine((lines) => lines.length !== 1)
      .optional(),
    constrainCrop: z.boolean().optional(),
    reset: z.literal(true).optional(),
  })
  .strict()
  .refine(({ reset, guides, upright, ...settings }) => {
    const edit = guides !== undefined || upright !== undefined || Object.keys(settings).length > 0;
    return reset ? !edit : edit && (!guides || upright === undefined || upright === "guided");
  });

function sourceGuides(guides: GeometryGuide[], photo: AgentPhotoSnapshot, sourceAspect: number) {
  const crop = photo.renderedCrop ?? photo.parameters.crop;
  const aspect = orientedAspect(photo.geometry, sourceAspect);
  const matrix = geometryMatrix(photo.geometry, sourceAspect);
  const inverse = matrix && invertGeometry(matrix);
  const toSource = ({ x, y }: GeometryGuide["start"]) => {
    const rotated = rotateCropPoint(
      { x: crop.x + x * crop.width, y: crop.y + y * crop.height },
      -crop.angle,
      aspect,
    );
    const source = inverse ? projectGeometry(inverse, rotated) : rotated;
    if (![source.x, source.y].every((n) => Number.isFinite(n) && n >= -1e-7 && n <= 1 + 1e-7))
      throw new Error("Guide outside source image");
    return { x: Math.max(0, Math.min(1, source.x)), y: Math.max(0, Math.min(1, source.y)) };
  };
  return z
    .array(cropGuideSchema)
    .parse(guides.map(({ start, end }) => ({ start: toSource(start), end: toSource(end) })));
}

export function resolveGeometryCommand(
  command: z.infer<typeof geometrySchema>,
  current: GeometrySettings,
  photo: AgentPhotoSnapshot,
  sourceAspect: number,
): { geometry: GeometrySettings; resolveUpright?: true } {
  const { reset, upright, guides, ...settings } = command;
  const geometry = reset
    ? { ...defaultGeometry, ...(current.orientation ? { orientation: current.orientation } : {}) }
    : { ...current, ...settings };
  if (guides?.length === 0) {
    delete geometry.guides;
    if (geometry.upright === "guided") delete geometry.correction;
  }
  let resolveUpright: true | undefined;
  if (upright !== undefined || guides?.length) {
    geometry.upright = upright ?? "guided";
    delete geometry.correction;
    if (guides?.length) geometry.guides = sourceGuides(guides, photo, sourceAspect);
    if (geometry.upright === "guided" && (geometry.guides?.length ?? 0) < 2) {
      if (guides === undefined) throw new Error("Guided Upright needs at least two guide lines");
    } else if (geometry.upright !== "off") resolveUpright = true;
  }
  if (!isGeometrySettings(geometry)) throw new Error("Invalid geometry settings");
  return resolveUpright ? { geometry, resolveUpright } : { geometry };
}
