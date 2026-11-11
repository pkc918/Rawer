import type { PhotoAdjustments } from "@/features/projects/types";

/** Sensor rendering inputs, with no inferred source temperature/tint or LUT. */
export type RawWhiteBalanceCalibration = {
  cameraToWorking: readonly (readonly number[])[];
  xyzToCamera: readonly (readonly number[])[];
  asShotGains: readonly number[];
};

export const kelvinToSlider = (kelvin: number) =>
  ((1 / 2000 - 1 / kelvin) / (1 / 2000 - 1 / 50000)) * 1000;
export const sliderToKelvin = (position: number) =>
  Math.max(
    2000,
    Math.min(50000, Math.round(1 / (1 / 2000 - (position / 1000) * (1 / 2000 - 1 / 50000)))),
  );

/** Source coordinates are unavailable unless explicitly supplied as user edits. */
export function rawTemperatureKelvin(values: PhotoAdjustments) {
  return values.temperatureKelvin;
}
export function rawTint(values: PhotoAdjustments) {
  return values.tintAbsolute;
}

const locus: readonly (readonly number[])[] = [
  [20.0, 0.18133, 0.26846],
  [30.0, 0.18208, 0.27119],
  [40.0, 0.18293, 0.27407],
  [50.0, 0.18388, 0.27709],
  [60.0, 0.18494, 0.28021],
  [70.0, 0.18611, 0.28342],
  [80.0, 0.1874, 0.28668],
  [90.0, 0.1888, 0.28997],
  [100.0, 0.19032, 0.29326],
  [125.0, 0.19462, 0.30141],
  [150.0, 0.19962, 0.30921],
  [175.0, 0.20525, 0.31647],
  [200.0, 0.21142, 0.32312],
  [225.0, 0.21807, 0.32909],
  [250.0, 0.22511, 0.33439],
  [275.0, 0.23247, 0.33904],
  [300.0, 0.2401, 0.34308],
  [325.0, 0.24792, 0.34655],
  [350.0, 0.25591, 0.34951],
  [375.0, 0.264, 0.352],
  [400.0, 0.27218, 0.35407],
  [425.0, 0.28039, 0.35577],
  [450.0, 0.28863, 0.35714],
  [475.0, 0.29685, 0.35823],
  [500.0, 0.30505, 0.35907],
];
const slopes: readonly number[] = [
  -0.26876, -0.28539, -0.3047, -0.32675, -0.35156, -0.37915, -0.40955, -0.44278, -0.47888, -0.58204,
  -0.70471, -0.84901, -1.0182, -1.2168, -1.4512, -1.7298, -2.0637, -2.4681, -2.9641, -3.5814,
  -4.3633, -5.3762, -6.7262, -8.5955, -11.324,
];

function inverse(m: readonly (readonly number[])[]) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-8)
    throw new Error("相机颜色矩阵不可逆，无法可靠显影");
  return [
    [e * i - f * h, c * h - b * i, b * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b * g - a * h, a * e - b * d],
  ].map((row) => row.map((v) => v / det));
}

/** Column-major matrix, calculated only after explicit user input; matches Rust. */
export function rawWhiteBalanceMatrix(
  input?: RawWhiteBalanceCalibration | null,
  kelvin?: number,
  tint?: number,
) {
  const identity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  if (kelvin === undefined && tint === undefined) return identity;
  if (!input) throw new Error("此 RAW 缺少白平衡渲染参数");
  if (kelvin !== undefined && (!Number.isFinite(kelvin) || kelvin < 2000 || kelvin > 50000))
    throw new Error("色温必须在 2000 到 50000 K 之间");
  if (tint !== undefined && (!Number.isFinite(tint) || Math.abs(tint) > 150))
    throw new Error("色调必须在 -150 到 150 之间");
  let gains: number[];
  if (kelvin !== undefined) {
    const mired = 1_000_000 / kelvin;
    const index = locus.findIndex((_, i) => i + 1 < locus.length && mired <= locus[i + 1][0]);
    const left = locus[index],
      right = locus[index + 1];
    const t = (mired - left[0]) / (right[0] - left[0]);
    const uv = [1, 2].map((i) => left[i] + t * (right[i] - left[i]));
    const vectors = [index, index + 1].map((i) =>
      [1, slopes[i]].map((v) => v / Math.hypot(1, slopes[i])),
    );
    const direction = [0, 1].map((i) => vectors[0][i] + t * (vectors[1][i] - vectors[0][i]));
    const length = Math.hypot(...direction);
    for (let i = 0; i < 2; i++) uv[i] += ((direction[i] / length) * (tint ?? 0)) / -3000;
    const xyz = [(1.5 * uv[0]) / uv[1], 1, (6 - 1.5 * uv[0] - 15 * uv[1]) / (3 * uv[1])];
    const camera = input.xyzToCamera.map((row) => row.reduce((sum, v, i) => sum + v * xyz[i], 0));
    if ([...camera, ...input.asShotGains].some((v) => !Number.isFinite(v) || v <= 0))
      throw new Error("此色温与色调组合超出相机的可标定范围");
    gains = camera.map((v, i) => camera[1] / v / (input.asShotGains[i] / input.asShotGains[1]));
  } else gains = [1, 2 ** (-(tint ?? 0) / 200), 1];
  const workingToCamera = inverse(input.cameraToWorking);
  return Float32Array.from(
    [0, 1, 2].flatMap((col) =>
      [0, 1, 2].map((row) =>
        gains.reduce(
          (sum, gain, k) => sum + input.cameraToWorking[row][k] * gain * workingToCamera[k][col],
          0,
        ),
      ),
    ),
  );
}
