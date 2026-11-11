import table from "../../../src-tauri/crates/rawer-engine/src/temperature-table.json";
import type { PhotoAdjustments } from "@/features/projects/types";

export type WhiteBalanceCoordinates = { temperature: number; tint: number };

/** Source calibration shared by the GPU and native adjustment pipelines. */
export type RawWhiteBalanceCalibration = {
  cameraToWorking: readonly (readonly number[])[];
  xyzToCamera: readonly (readonly number[])[];
  asShotGains: readonly number[];
  asShot?: WhiteBalanceCoordinates | null;
  calibrations?: readonly {
    temperature: number;
    xyzToCamera: readonly (readonly number[])[];
    cameraCalibration: readonly (readonly number[])[];
    analogBalance: readonly number[];
  }[];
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

/** Robertson inverse coordinates, using the same scientific table as Rust. */
export function whiteBalanceXyz(temperature: number, tint: number) {
  const mired = 1e6 / temperature;
  const index = table.findIndex((_, i) => i + 1 < table.length && mired <= table[i + 1][0]);
  const a = table[index < 0 ? table.length - 2 : index],
    b = table[index < 0 ? table.length - 1 : index + 1];
  const t = (mired - a[0]) / (b[0] - a[0]);
  const directions = [a, b].map((r) => [1, r[3]].map((v) => v / Math.hypot(1, r[3])));
  const axis = [0, 1].map((i) => directions[0][i] * (1 - t) + directions[1][i] * t);
  const length = Math.hypot(...axis);
  const [u, v] = [0, 1].map(
    (i) => a[i + 1] * (1 - t) + b[i + 1] * t - ((axis[i] / length) * tint) / 3000,
  );
  return [(1.5 * u) / v, 1, (6 - 1.5 * u - 15 * v) / (3 * v)];
}
function calibrationAt(input: RawWhiteBalanceCalibration, temperature: number) {
  const [a, b] = input.calibrations ?? [];
  if (!a) return input.xyzToCamera;
  const right = b ?? a;
  const span = 1 / right.temperature - 1 / a.temperature;
  const weight =
    Math.abs(span) < 1e-12
      ? 0
      : Math.max(0, Math.min(1, (1 / temperature - 1 / a.temperature) / span));
  const cm = a.xyzToCamera.map((row, r) =>
    row.map((v, c) => v * (1 - weight) + right.xyzToCamera[r][c] * weight),
  );
  const cc = a.cameraCalibration.map((row, r) =>
    row.map((v, c) => v * (1 - weight) + right.cameraCalibration[r][c] * weight),
  );
  return cc.map((row, r) =>
    [0, 1, 2].map((c) => row.reduce((sum, v, k) => sum + v * cm[k][c], 0) * a.analogBalance[r]),
  );
}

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
  if (input.asShot) {
    const source = input.asShot;
    const target = { temperature: kelvin ?? source.temperature, tint: tint ?? source.tint };
    if (
      Math.abs(target.temperature - source.temperature) < 0.01 &&
      Math.abs(target.tint - source.tint) < 0.001
    )
      return identity;
    const response = (point: WhiteBalanceCoordinates) => {
      const xyz = whiteBalanceXyz(point.temperature, point.tint);
      return calibrationAt(input, point.temperature).map((row) =>
        row.reduce((sum, v, i) => sum + v * xyz[i], 0),
      );
    };
    const base = response(source),
      next = response(target);
    if ([...base, ...next].some((v) => !Number.isFinite(v) || v <= 0))
      throw new Error("此色温与色调组合超出相机的可标定范围");
    gains = next.map((v, i) => next[1] / v / (base[1] / base[i]));
  } else if (kelvin !== undefined) {
    const xyz = whiteBalanceXyz(kelvin, tint ?? 0);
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
