import type { Point } from "./canvas-viewport";
import { decodeMaskField, maxMaskFieldBytes, type MaskField } from "./mask-field";

export type MaskTool = "brush" | "linear" | "radial";
export const rangeMaskKinds = ["color", "luminance", "depth"] as const;
export type RangeMaskKind = (typeof rangeMaskKinds)[number];
export const smartMaskKinds = [
  "subject",
  "sky",
  "background",
  "landscape",
  "object",
  "people",
] as const;
export type SmartMaskKind = (typeof smartMaskKinds)[number];
export type RangeMaskShape = {
  kind: "range";
  source: RangeMaskKind;
  field: MaskField;
  min: number;
  max: number;
  feather: number;
};
export type SmartMaskShape = {
  kind: "smart";
  source: SmartMaskKind;
  field: MaskField;
  label?: string;
};
export type MaskShape =
  | { kind: "brush"; points: Point[]; radius: number; feather: number }
  | { kind: "linear"; start: Point; end: Point }
  | { kind: "radial"; start: Point; end: Point; feather: number }
  | RangeMaskShape
  | SmartMaskShape;

export type MaskOperation = "add" | "subtract" | "intersect";
export type MaskComponent = MaskShape & { operation: MaskOperation };
export const defaultMaskAdjustments = { exposure: 0, shadows: 0, highlights: 0, saturation: 0 };
export type MaskAdjustments = typeof defaultMaskAdjustments;
export type PhotoMask = {
  id: string;
  name: string;
  enabled: boolean;
  inverted: boolean;
  adjustments: MaskAdjustments;
  components: MaskComponent[];
};
export type MaskSettings = { items: PhotoMask[] };

export const maxMasks = 16;
export const maxMaskComponents = 64;
export const maxMaskPoints = 2048;
export const maxMaskTotalPoints = 16384;
export const defaultMasks: MaskSettings = { items: [] };

export function maskHasEffect(mask: PhotoMask) {
  const { exposure, shadows, highlights, saturation } = mask.adjustments;
  return mask.enabled && Boolean(exposure || shadows || highlights || saturation);
}

const validated = new WeakSet<MaskSettings>();
export function validateMasks(settings: MaskSettings) {
  if (validated.has(settings)) return;
  const invalid = () => {
    throw new Error("蒙版参数无效");
  };
  const range = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const point = (p: Point) => p && range(p.x, 0, 1) && range(p.y, 0, 1);
  if (!settings || !Array.isArray(settings.items) || settings.items.length > maxMasks) invalid();
  const ids = new Set<string>();
  let pointCount = 0;
  let fieldBytes = 0;
  for (const mask of settings.items) {
    if (
      !mask ||
      typeof mask.id !== "string" ||
      !mask.id ||
      mask.id.length > 80 ||
      ids.has(mask.id) ||
      typeof mask.name !== "string" ||
      !mask.name ||
      mask.name.length > 80 ||
      typeof mask.enabled !== "boolean" ||
      typeof mask.inverted !== "boolean" ||
      !mask.adjustments ||
      !Array.isArray(mask.components) ||
      !mask.components.length ||
      mask.components.length > maxMaskComponents
    )
      invalid();
    ids.add(mask.id);
    for (const key of Object.keys(defaultMaskAdjustments) as (keyof MaskAdjustments)[]) {
      const limit = key === "exposure" ? 5 : 100;
      if (!range(mask.adjustments[key], -limit, limit)) invalid();
    }
    for (const shape of mask.components) {
      if (!shape || !(["add", "subtract", "intersect"] as const).includes(shape.operation))
        invalid();
      if (shape.kind === "brush") {
        if (
          !Array.isArray(shape.points) ||
          !shape.points.length ||
          shape.points.length > maxMaskPoints ||
          !shape.points.every(point) ||
          !range(shape.radius, 0.001, 0.5) ||
          !range(shape.feather, 0, 1)
        )
          invalid();
        pointCount += shape.points.length;
        if (pointCount > maxMaskTotalPoints) invalid();
      } else if (shape.kind === "linear" || shape.kind === "radial") {
        if (!point(shape.start) || !point(shape.end)) invalid();
        if (shape.kind === "radial" && !range(shape.feather, 0, 1)) invalid();
      } else if (shape.kind === "range" || shape.kind === "smart") {
        if (!shape.field) invalid();
        fieldBytes += decodeMaskField(shape.field).length;
        if (fieldBytes > maxMaskFieldBytes) invalid();
        if (shape.kind === "range") {
          if (
            !rangeMaskKinds.includes(shape.source) ||
            !range(shape.min, 0, 1) ||
            !range(shape.max, shape.min, 1) ||
            !range(shape.feather, 0, 1)
          )
            invalid();
        } else if (
          !smartMaskKinds.includes(shape.source) ||
          (shape.label !== undefined &&
            (typeof shape.label !== "string" || shape.label.length > 80))
        )
          invalid();
      } else invalid();
    }
  }
  validated.add(settings);
}
