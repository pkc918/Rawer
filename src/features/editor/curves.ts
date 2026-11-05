export type CurvePoint = { x: number; y: number };
export const curveChannels = ["rgb", "red", "green", "blue"] as const;
export type CurveChannel = (typeof curveChannels)[number];
export const curveRegions = ["shadows", "darks", "lights", "highlights"] as const;
export const curveRegionLabels = {
  shadows: "阴影",
  darks: "暗调",
  lights: "亮调",
  highlights: "高光",
};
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
export type CurveTool = { mode: "point" | "parametric"; channel: CurveChannel };
export const curveLutSize = 4096;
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
export function hasCurves(curves?: CurveSettings) {
  return Boolean(
    curves &&
    (curveChannels.some(
      (key) =>
        curves[key].some((p) => p.x !== p.y) ||
        curves[key][0].x !== 0 ||
        curves[key][curves[key].length - 1].x !== 255,
    ) ||
      curveRegions.some((key) => curves.parametric[key] !== 0)),
  );
}
export const sameCurves = (a?: CurveSettings, b?: CurveSettings) =>
  JSON.stringify(resolveCurves(a)) === JSON.stringify(resolveCurves(b));

/** Shape-preserving cubic interpolation, including nonuniform and inverted curves. */
export function evaluateCurve(points: CurvePoint[], x: number): number {
  if (x <= points[0].x) return points[0].y;
  if (x >= points[points.length - 1].x) return points[points.length - 1].y;
  const slope = (i: number) => (points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x);
  const tangent = (i: number) => {
    if (i === 0) return slope(0);
    if (i === points.length - 1) return slope(i - 1);
    const a = slope(i - 1),
      b = slope(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const i = points.findIndex((p) => p.x > x) - 1;
  const a = points[i],
    b = points[i + 1],
    width = b.x - a.x,
    t = (x - a.x) / width;
  const d = slope(i);
  let m0 = tangent(i),
    m1 = tangent(i + 1);
  if (d === 0) m0 = m1 = 0;
  else {
    const length = (m0 / d) ** 2 + (m1 / d) ** 2;
    if (length > 9) {
      const limit = 3 / Math.sqrt(length);
      m0 *= limit;
      m1 *= limit;
    }
  }
  return (
    (2 * t ** 3 - 3 * t * t + 1) * a.y +
    (t ** 3 - 2 * t * t + t) * width * m0 +
    (-2 * t ** 3 + 3 * t * t) * b.y +
    (t ** 3 - t * t) * width * m1
  );
}
export function evaluateParametric(p: ParametricCurve, x: number) {
  const bounds = [0, ...p.splits, 255];
  const region = Math.min(3, bounds.findIndex((b, i) => i > 0 && x <= b) - 1);
  const index = Math.max(0, region),
    left = bounds[index],
    width = bounds[index + 1] - left;
  // A smooth bounded warp: joins have unit slope and cannot invert a region.
  return (
    x +
    (p[curveRegions[index]] / 100) * 0.25 * width * Math.sin((Math.PI * (x - left)) / width) ** 2
  );
}
export function curveGraphPath(points: CurvePoint[], parametric?: ParametricCurve) {
  return Array.from(
    { length: 256 },
    (_, x) =>
      `${x ? "L" : "M"}${x},${(255 - (parametric ? evaluateParametric(parametric, x) : evaluateCurve(points, x))).toFixed(3)}`,
  ).join(" ");
}
export function buildCurveLut(curves?: CurveSettings) {
  const p = resolveCurves(curves);
  const table = new Float32Array(curveLutSize * 4);
  for (let i = 0; i < curveLutSize; i++) {
    const x = (i * 255) / (curveLutSize - 1);
    table[i * 4] = evaluateCurve(p.rgb, evaluateParametric(p.parametric, x)) / 255;
    for (let c = 1; c < 4; c++) table[i * 4 + c] = evaluateCurve(p[curveChannels[c]], x) / 255;
  }
  return table;
}
export function sampleCurveLut(table: Float32Array, value: number, channel: number) {
  const x = Math.max(0, Math.min(1, value)) * (curveLutSize - 1),
    i = Math.floor(x),
    t = x - i;
  return (
    table[i * 4 + channel] * (1 - t) + table[Math.min(curveLutSize - 1, i + 1) * 4 + channel] * t
  );
}
export function mapCurveColor(c: readonly number[], table: Float32Array, refineSaturation: number) {
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    target = sampleCurveLut(table, y, 0);
  const scaled = c.map((v) => (y > 1e-10 ? (v * target) / y : target));
  let gamut = 1;
  for (const v of scaled) {
    const d = v - target;
    if (d > 0) gamut = Math.min(gamut, (1 - target) / d);
    if (d < 0) gamut = Math.min(gamut, -target / d);
  }
  return c.map((v, i) => {
    const preserved = target + (scaled[i] - target) * gamut;
    return sampleCurveLut(
      table,
      preserved * (1 - refineSaturation / 100) +
        (sampleCurveLut(table, v, 0) * refineSaturation) / 100,
      i + 1,
    );
  });
}
export function applyBitmapCurves(pixels: Uint8ClampedArray, curves?: CurveSettings) {
  if (!hasCurves(curves)) return;
  const table = buildCurveLut(curves);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const rgb = mapCurveColor(
      [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255],
      table,
      curves!.refineSaturation,
    );
    for (let c = 0; c < 3; c++) pixels[i + c] = rgb[c] * 255;
  }
}

/** Approximate input from displayed RGB; clipped/nonmonotone mappings are ambiguous. */
export function curveSampleInput(
  curves: CurveSettings,
  channel: CurveChannel,
  rgb: readonly number[],
) {
  const table = buildCurveLut(curves);
  const input = rgb.map((value, c) => {
    let nearest = 0,
      distance = Infinity;
    for (let x = 0; x <= 255; x++) {
      const mapped = sampleCurveLut(table, sampleCurveLut(table, x / 255, 0), c + 1) * 255;
      const diff = Math.abs(mapped - value);
      if (diff < distance) {
        nearest = x;
        distance = diff;
      }
    }
    return nearest;
  });
  return Math.round(
    channel === "rgb"
      ? 0.2126 * input[0] + 0.7152 * input[1] + 0.0722 * input[2]
      : input[curveChannels.indexOf(channel) - 1],
  );
}
