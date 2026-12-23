import type { Point } from "./canvas-viewport";
import { decodeMaskField, maxMaskFieldBytes, type MaskField } from "./mask-field";
import {
  defaultMaskAdjustments,
  maskAdjustmentRanges,
  maskTools,
  maxMaskLabelLength,
  maxMasks,
  rangeMaskKinds,
  smartMaskKinds,
  type MaskAdjustments,
} from "@rawer/shared";

export { defaultMaskAdjustments, maxMasks, rangeMaskKinds, smartMaskKinds, type MaskAdjustments };
export type MaskTool = (typeof maskTools)[number];
export type RangeMaskKind = (typeof rangeMaskKinds)[number];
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
export type MaskOverlayDraft = {
  component: MaskComponent;
  action: "new" | "add" | "subtract" | "replace";
  index?: number;
};
export type MaskOverlayHandle = {
  preview: (draft?: MaskOverlayDraft) => void;
};
export type PhotoMask = {
  id: string;
  name: string;
  enabled: boolean;
  inverted: boolean;
  adjustments: MaskAdjustments;
  components: MaskComponent[];
};
export type MaskSettings = { items: PhotoMask[] };

export const maxMaskComponents = 64;
export const maxMaskPoints = 2048;
export const maxMaskTotalPoints = 16384;
export const defaultMasks: MaskSettings = { items: [] };
const maskAdjustmentKeys = Object.keys(maskAdjustmentRanges) as (keyof MaskAdjustments)[];

export function maskHasEffect(mask: PhotoMask) {
  const { exposure, shadows, highlights, saturation } = mask.adjustments;
  return mask.enabled && Boolean(exposure || shadows || highlights || saturation);
}

const validated = new WeakSet<MaskSettings>();
const validatedComponents = new WeakMap<MaskComponent, { points: number; fieldBytes: number }>();

function samePoint(a: Point, b: Point) {
  return a === b || (a.x === b.x && a.y === b.y);
}

function sameField(a: MaskField, b: MaskField) {
  return a === b || (a.width === b.width && a.height === b.height && a.data === b.data);
}

function sameComponent(a: MaskComponent, b: MaskComponent) {
  if (a === b) return true;
  if (a.kind !== b.kind || a.operation !== b.operation) return false;
  if (a.kind === "brush") {
    if (b.kind !== "brush" || a.radius !== b.radius || a.feather !== b.feather) return false;
    if (a.points === b.points) return true;
    return (
      a.points.length === b.points.length &&
      a.points.every((point, index) => samePoint(point, b.points[index]))
    );
  }
  if (a.kind === "linear" || a.kind === "radial") {
    if (b.kind !== a.kind) return false;
    if (!samePoint(a.start, b.start) || !samePoint(a.end, b.end)) return false;
    return a.kind !== "radial" || (b.kind === "radial" && a.feather === b.feather);
  }
  if (a.kind === "range") {
    return (
      b.kind === "range" &&
      a.source === b.source &&
      a.min === b.min &&
      a.max === b.max &&
      a.feather === b.feather &&
      sameField(a.field, b.field)
    );
  }
  return (
    b.kind === "smart" &&
    a.source === b.source &&
    a.label === b.label &&
    sameField(a.field, b.field)
  );
}

export function sameMasks(a: MaskSettings, b: MaskSettings) {
  if (a === b) return true;
  if (a.items.length !== b.items.length) return false;
  return a.items.every((mask, index) => {
    const other = b.items[index];
    if (mask === other) return true;
    return (
      mask.id === other.id &&
      mask.name === other.name &&
      mask.enabled === other.enabled &&
      mask.inverted === other.inverted &&
      maskAdjustmentKeys.every((key) => mask.adjustments[key] === other.adjustments[key]) &&
      mask.components.length === other.components.length &&
      mask.components.every((component, componentIndex) =>
        sameComponent(component, other.components[componentIndex]),
      )
    );
  });
}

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
      mask.id.length > maxMaskLabelLength ||
      ids.has(mask.id) ||
      typeof mask.name !== "string" ||
      !mask.name ||
      mask.name.length > maxMaskLabelLength ||
      typeof mask.enabled !== "boolean" ||
      typeof mask.inverted !== "boolean" ||
      !mask.adjustments ||
      !Array.isArray(mask.components) ||
      !mask.components.length ||
      mask.components.length > maxMaskComponents
    )
      invalid();
    ids.add(mask.id);
    for (const key of maskAdjustmentKeys) {
      const [min, max] = maskAdjustmentRanges[key];
      if (!range(mask.adjustments[key], min, max)) invalid();
    }
    for (const shape of mask.components) {
      if (!shape) invalid();
      const cached = validatedComponents.get(shape);
      if (cached) {
        pointCount += cached.points;
        fieldBytes += cached.fieldBytes;
        if (pointCount > maxMaskTotalPoints || fieldBytes > maxMaskFieldBytes) invalid();
        continue;
      }
      if (!(["add", "subtract", "intersect"] as const).includes(shape.operation)) invalid();
      let points = 0;
      let bytes = 0;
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
        points = shape.points.length;
      } else if (shape.kind === "linear" || shape.kind === "radial") {
        if (!point(shape.start) || !point(shape.end)) invalid();
        if (shape.kind === "radial" && !range(shape.feather, 0, 1)) invalid();
      } else if (shape.kind === "range" || shape.kind === "smart") {
        if (!shape.field) invalid();
        bytes = decodeMaskField(shape.field).length;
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
            (typeof shape.label !== "string" || shape.label.length > maxMaskLabelLength))
        )
          invalid();
      } else invalid();
      pointCount += points;
      fieldBytes += bytes;
      if (pointCount > maxMaskTotalPoints || fieldBytes > maxMaskFieldBytes) invalid();
      validatedComponents.set(shape, { points, fieldBytes: bytes });
    }
  }
  validated.add(settings);
}
