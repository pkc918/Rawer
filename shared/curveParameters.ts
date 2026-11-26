export type CurvePoint = { x: number; y: number };
export const curveChannels = ["rgb", "red", "green", "blue"] as const;
export type CurveChannel = (typeof curveChannels)[number];
export const curveRegions = ["shadows", "darks", "lights", "highlights"] as const;
export type CurveRegion = (typeof curveRegions)[number];
export type ParametricCurve = Record<CurveRegion, number> & { splits: [number, number, number] };
export type CurveSettings = Record<CurveChannel, CurvePoint[]> & {
  parametric: ParametricCurve;
  refineSaturation: number;
};
export type CurveChanges = Partial<Record<CurveChannel, CurvePoint[]>> & {
  parametric?: Partial<ParametricCurve>;
  refineSaturation?: number;
};
export const linearCurve = (): CurvePoint[] => [
  { x: 0, y: 0 },
  { x: 255, y: 255 },
];
export function resolveCurves(curves?: CurveSettings): CurveSettings {
  return {
    rgb: (curves?.rgb ?? linearCurve()).map((p) => ({ ...p })),
    red: (curves?.red ?? linearCurve()).map((p) => ({ ...p })),
    green: (curves?.green ?? linearCurve()).map((p) => ({ ...p })),
    blue: (curves?.blue ?? linearCurve()).map((p) => ({ ...p })),
    parametric: {
      shadows: 0,
      darks: 0,
      lights: 0,
      highlights: 0,
      ...curves?.parametric,
      splits: [...(curves?.parametric?.splits ?? [64, 128, 192])],
    },
    refineSaturation: curves?.refineSaturation ?? 100,
  };
}
export function validateCurves(curves: CurveSettings) {
  for (const key of Object.keys(curves))
    if (![...curveChannels, "parametric", "refineSaturation"].includes(key))
      throw new Error(`不支持的曲线参数 ${key}`);
  for (const channel of curveChannels) {
    const points = curves[channel];
    if (!Array.isArray(points) || points.length < 2 || points.length > 32)
      throw new Error("曲线需要 2 到 32 个控制点");
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (
        !point ||
        Object.keys(point).some((key) => key !== "x" && key !== "y") ||
        !Number.isInteger(point.x) ||
        !Number.isInteger(point.y) ||
        point.x < 0 ||
        point.x > 255 ||
        point.y < 0 ||
        point.y > 255 ||
        (i && point.x <= points[i - 1].x)
      )
        throw new Error("曲线输入必须严格递增，输入输出必须是 0 到 255 的整数");
    }
  }
  if (
    !curves.parametric ||
    Object.keys(curves.parametric).some((key) => ![...curveRegions, "splits"].includes(key))
  )
    throw new Error("无效的参数曲线");
  for (const key of curveRegions)
    if (!Number.isFinite(curves.parametric[key]) || Math.abs(curves.parametric[key]) > 100)
      throw new Error("参数曲线必须在 -100 到 100 之间");
  const splits = curves.parametric.splits;
  if (
    !Array.isArray(splits) ||
    splits.length !== 3 ||
    splits.some((v, i) => !Number.isInteger(v) || v < 1 || v > 254 || (i > 0 && v <= splits[i - 1]))
  )
    throw new Error("曲线区域分界必须严格递增且在 1 到 254 之间");
  if (
    !Number.isFinite(curves.refineSaturation) ||
    curves.refineSaturation < 0 ||
    curves.refineSaturation > 100
  )
    throw new Error("精细饱和度必须在 0 到 100 之间");
}

/** Validate partial tool edits before filling any omitted controls. */
export function isCurveChanges(value: unknown): value is CurveChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (!entries.length || entries.some(([, parameter]) => parameter === undefined)) return false;
  let parametric: object = {};
  if ("parametric" in value) {
    const patch = value.parametric;
    if (
      !patch ||
      typeof patch !== "object" ||
      Array.isArray(patch) ||
      Object.values(patch).some((parameter) => parameter === undefined)
    )
      return false;
    parametric = patch;
  }
  if (entries.length === 1 && entries[0][0] === "parametric" && !Object.keys(parametric).length)
    return false;
  const defaults = resolveCurves();
  try {
    validateCurves({
      ...defaults,
      ...value,
      parametric: { ...defaults.parametric, ...parametric },
    });
    return true;
  } catch {
    return false;
  }
}

/** Merge partial regions while replacing only explicitly supplied point channels. */
export function mergeCurveChanges(previous: CurveChanges, changes: CurveChanges): CurveChanges {
  return structuredClone({
    ...previous,
    ...changes,
    ...(changes.parametric
      ? { parametric: { ...previous.parametric, ...changes.parametric } }
      : {}),
  });
}
