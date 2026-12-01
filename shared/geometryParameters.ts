type Point = { x: number; y: number };

export type Matrix = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];
export type PhotoOrientation = { turns: number; flipX: boolean; flipY: boolean };
export type OrientationAction = "left" | "right" | "flipX" | "flipY";
const defaultOrientation: PhotoOrientation = { turns: 0, flipX: false, flipY: false };
const turns = [
  [1, 0, 0, 1],
  [0, -1, 1, 0],
  [-1, 0, 0, -1],
  [0, 1, -1, 0],
] as const;

export function changeOrientation(
  value: PhotoOrientation = defaultOrientation,
  action: OrientationAction,
): PhotoOrientation {
  if (action === "flipX" || action === "flipY") return { ...value, [action]: !value[action] };
  return {
    turns: (value.turns + (action === "right" ? 1 : 3)) % 4,
    flipX: value.flipY,
    flipY: value.flipX,
  };
}

export function transposePhoto(value?: GeometrySettings) {
  return Boolean(value?.orientation && value.orientation.turns % 2);
}

export function orientedAspect(value: GeometrySettings | undefined, sourceAspect: number) {
  return transposePhoto(value) ? 1 / sourceAspect : sourceAspect;
}

export function centeredOrientation(value: PhotoOrientation = defaultOrientation): Matrix {
  const [a, b, c, d] = turns[value.turns];
  const x = value.flipX ? -1 : 1,
    y = value.flipY ? -1 : 1;
  return [a * x, b * x, 0, c * y, d * y, 0, 0, 0, 1];
}

export type GeometryGuide = { start: Point; end: Point };
export const uprightModes = ["off", "auto", "level", "vertical", "full", "guided"] as const;
export type UprightMode = (typeof uprightModes)[number];

export const geometryControls = {
  vertical: { label: "垂直", min: -100, max: 100, step: 1, value: 0 },
  horizontal: { label: "水平", min: -100, max: 100, step: 1, value: 0 },
  rotate: { label: "旋转", min: -10, max: 10, step: 0.1, value: 0 },
  aspect: { label: "长宽比", min: -100, max: 100, step: 1, value: 0 },
  scale: { label: "缩放", min: 50, max: 150, step: 1, value: 100 },
  offsetX: { label: "横向补正", min: -100, max: 100, step: 0.1, value: 0 },
  offsetY: { label: "纵向补正", min: -100, max: 100, step: 0.1, value: 0 },
} as const;
type GeometryControl = keyof typeof geometryControls;

export const manualGeometryKeys = Object.keys(geometryControls) as GeometryControl[];
export type GeometrySettings = Record<GeometryControl, number> & {
  upright: UprightMode;
  correction?: Matrix;
  guides?: GeometryGuide[];
  orientation?: PhotoOrientation;
  constrainCrop?: boolean;
};
export const defaultGeometry: GeometrySettings = {
  upright: "off",
  vertical: 0,
  horizontal: 0,
  rotate: 0,
  aspect: 0,
  scale: 100,
  offsetX: 0,
  offsetY: 0,
};
export const identityGeometry: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function multiplyGeometry(a: Matrix, b: Matrix): Matrix {
  const entry = (i: number, j: number) => a[i] * b[j] + a[i + 1] * b[j + 3] + a[i + 2] * b[j + 6];
  return [
    entry(0, 0),
    entry(0, 1),
    entry(0, 2),
    entry(3, 0),
    entry(3, 1),
    entry(3, 2),
    entry(6, 0),
    entry(6, 1),
    entry(6, 2),
  ];
}

export function invertGeometry([a, b, c, d, e, f, g, h, i]: Matrix): Matrix | undefined {
  const inverse: Matrix = [
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ];
  const det = a * inverse[0] + b * inverse[3] + c * inverse[6];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-8) return;
  return inverse.map((value) => value / det) as unknown as Matrix;
}

export function projectGeometry(matrix: Matrix, { x, y }: Point): Point {
  const w = matrix[6] * x + matrix[7] * y + matrix[8];
  if (w <= 1e-8) return { x: NaN, y: NaN };
  return {
    x: (matrix[0] * x + matrix[1] * y + matrix[2]) / w,
    y: (matrix[3] * x + matrix[4] * y + matrix[5]) / w,
  };
}

export function validateGeometry(value: GeometrySettings) {
  const validPoint = (point: Point) =>
    point &&
    Object.keys(point).length === 2 &&
    [point.x, point.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
  if (
    !value ||
    !uprightModes.includes(value.upright) ||
    (value.constrainCrop !== undefined && typeof value.constrainCrop !== "boolean") ||
    (value.orientation !== undefined &&
      (!value.orientation ||
        Object.keys(value.orientation).length !== 3 ||
        ![0, 1, 2, 3].includes(value.orientation.turns) ||
        typeof value.orientation.flipX !== "boolean" ||
        typeof value.orientation.flipY !== "boolean")) ||
    manualGeometryKeys.some((key) => {
      const { min, max } = geometryControls[key];
      return !Number.isFinite(value[key]) || value[key] < min || value[key] > max;
    }) ||
    (value.correction !== undefined &&
      (!Array.isArray(value.correction) ||
        value.correction.length !== 9 ||
        !value.correction.every((n) => Number.isFinite(n) && Math.abs(n) <= 4) ||
        !invertGeometry(value.correction))) ||
    (value.guides !== undefined &&
      (!Array.isArray(value.guides) ||
        value.guides.length > 4 ||
        !value.guides.every(
          (guide) =>
            guide &&
            Object.keys(guide).length === 2 &&
            validPoint(guide.start) &&
            validPoint(guide.end),
        )))
  )
    throw new Error("几何变换参数无效");
}

export function hasGeometry(value?: GeometrySettings) {
  return Boolean(
    value &&
    ((value.orientation &&
      (value.orientation.turns || value.orientation.flipX || value.orientation.flipY)) ||
      (value.upright !== "off" && value.correction?.some((n, i) => n !== identityGeometry[i])) ||
      manualGeometryKeys.some((key) => value[key] !== defaultGeometry[key])),
  );
}

export function sameGeometry(a?: GeometrySettings, b?: GeometrySettings) {
  if (a === b) return true;
  const left = a ?? defaultGeometry,
    right = b ?? defaultGeometry;
  return (
    left.upright === right.upright &&
    Boolean(left.constrainCrop) === Boolean(right.constrainCrop) &&
    (left.orientation?.turns ?? 0) === (right.orientation?.turns ?? 0) &&
    Boolean(left.orientation?.flipX) === Boolean(right.orientation?.flipX) &&
    Boolean(left.orientation?.flipY) === Boolean(right.orientation?.flipY) &&
    manualGeometryKeys.every((key) => left[key] === right[key]) &&
    JSON.stringify(left.guides) === JSON.stringify(right.guides) &&
    JSON.stringify(left.correction) === JSON.stringify(right.correction)
  );
}

/** Composes the Upright correction and the manual controls in centered normalized coordinates. */
export function geometryMatrix(
  value: GeometrySettings | undefined,
  sourceAspect: number,
): Matrix | undefined {
  if (!value || !hasGeometry(value) || !Number.isFinite(sourceAspect) || sourceAspect <= 0) return;
  const imageAspect = orientedAspect(value, sourceAspect);
  const radians = (value.rotate * Math.PI) / 180;
  const c = Math.cos(radians),
    s = Math.sin(radians);
  const xScale = (value.scale / 100) * 2 ** (value.aspect / 200);
  const yScale = (value.scale / 100) * 2 ** (-value.aspect / 200);
  const perspective: Matrix = [1, 0, 0, 0, 1, 0, value.horizontal / 140, value.vertical / 140, 1];
  const manual: Matrix = [
    c * xScale,
    (-s * yScale) / imageAspect,
    value.offsetX / 100,
    s * xScale * imageAspect,
    c * yScale,
    value.offsetY / 100,
    0,
    0,
    1,
  ];
  const upright = value.upright !== "off" ? value.correction : undefined;
  const centered = multiplyGeometry(
    multiplyGeometry(manual, perspective),
    multiplyGeometry(centeredOrientation(value.orientation), upright ?? identityGeometry),
  );
  return multiplyGeometry(
    multiplyGeometry([1, 0, 0.5, 0, 1, 0.5, 0, 0, 1], centered),
    [1, 0, -0.5, 0, 1, -0.5, 0, 0, 1],
  );
}

const geometryKeys = new Set([
  ...manualGeometryKeys,
  "upright",
  "correction",
  "guides",
  "orientation",
  "constrainCrop",
]);

export function isGeometrySettings(value: unknown): value is GeometrySettings {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !geometryKeys.has(key))
  )
    return false;
  try {
    validateGeometry(value as GeometrySettings);
    return true;
  } catch {
    return false;
  }
}
