import {
  curveChannels,
  curveRegions,
  resolveCurves,
  type CurvePoint,
  type CurveChannel,
  type ParametricCurve,
  type CurveSettings,
} from "@rawer/shared";
export {
  curveChannels,
  curveRegions,
  linearCurve,
  resolveCurves,
  validateCurves,
  type CurvePoint,
  type CurveChannel,
  type CurveRegion,
  type ParametricCurve,
  type CurveSettings,
  type CurveChanges,
} from "@rawer/shared";

export const curveRegionLabels = {
  shadows: "阴影",
  darks: "暗调",
  lights: "亮调",
  highlights: "高光",
};
export type CurveTool = { mode: "point" | "parametric"; channel: CurveChannel };
export const curveLutSize = 4096;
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
