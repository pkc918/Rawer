import type { PhotoAdjustments } from "@/features/projects/types";

/** Per-photo, native-calibrated camera-space gains. The frontend only interpolates. */
type CameraWhiteBalanceCalibration = {
  source?: "camera";
  asShotTemperatureKelvin: number;
  asShotTint?: number;
  asShotGains?: readonly number[];
  cameraToWorking: readonly (readonly number[])[];
  workingToCamera: readonly (readonly number[])[];
  samples: readonly {
    temperatureKelvin: number;
    cameraGains: readonly number[];
    cameraNeutral?: readonly number[];
    tintDirection?: readonly number[];
  }[];
  legacyTemperatures: readonly number[];
  legacyTints?: readonly (number | null)[];
};
export type RawWhiteBalanceCalibration =
  | CameraWhiteBalanceCalibration
  | {
      source: "system";
      asShotTemperatureKelvin: number;
      legacyTemperatures: readonly number[];
    };

export const kelvinToSlider = (kelvin: number) =>
  ((1 / 2000 - 1 / kelvin) / (1 / 2000 - 1 / 50000)) * 1000;
export const sliderToKelvin = (position: number) =>
  Math.max(
    2000,
    Math.min(50000, Math.round(1 / (1 / 2000 - (position / 1000) * (1 / 2000 - 1 / 50000)))),
  );

export function rawTemperatureKelvin(
  values: PhotoAdjustments,
  calibration?: RawWhiteBalanceCalibration | null,
) {
  if (values.temperatureKelvin !== undefined) return values.temperatureKelvin;
  if (!calibration) return undefined;
  const legacy = values.temperature ?? 0;
  if (!legacy) return calibration.asShotTemperatureKelvin;
  const position = Math.max(0, Math.min(200, legacy + 100));
  const start = Math.floor(position),
    end = Math.ceil(position);
  return Math.round(
    calibration.legacyTemperatures[start] +
      (position - start) *
        (calibration.legacyTemperatures[end] - calibration.legacyTemperatures[start]),
  );
}

export function rawTint(values: PhotoAdjustments, calibration?: RawWhiteBalanceCalibration | null) {
  if (values.tintAbsolute !== undefined) return values.tintAbsolute;
  if (!calibration || calibration.source === "system") return undefined;
  const offset = values.tint ?? 0;
  if (!offset) return calibration.asShotTint;
  const position = Math.max(0, Math.min(200, offset + 100));
  const a = calibration.legacyTints?.[Math.floor(position)];
  const b = calibration.legacyTints?.[Math.ceil(position)];
  if (a == null || b == null) return undefined;
  return a + (b - a) * (position % 1);
}

/** Column-major matrix for WebGL; matches WhiteBalanceCalibration::matrix. */
export function rawWhiteBalanceMatrix(
  calibration?: RawWhiteBalanceCalibration | null,
  kelvin?: number,
  tint?: number,
) {
  const identity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  if (kelvin === undefined && tint === undefined) return identity;
  if (!calibration) throw new Error("此 RAW 缺少可用的开尔文白平衡校准");
  if (calibration.source === "system") throw new Error("系统白平衡必须从 RAW 显影会话调整");
  kelvin ??= calibration.asShotTemperatureKelvin;
  if (!Number.isFinite(kelvin) || kelvin < 2000 || kelvin > 50000)
    throw new Error("色温必须在 2000 到 50000 K 之间");
  if (tint !== undefined && (!Number.isFinite(tint) || Math.abs(tint) > 150))
    throw new Error("色调必须在 -150 到 150 之间");
  if (
    Math.abs(kelvin - calibration.asShotTemperatureKelvin) < 0.5 &&
    (tint === undefined || Math.abs(tint - (calibration.asShotTint ?? 0)) < 0.005)
  )
    return identity;
  const index = calibration.samples.findIndex(
    (sample, i) => i > 0 && kelvin <= sample.temperatureKelvin,
  );
  if (index < 1) throw new Error("色温校准数据不完整");
  const left = calibration.samples[index - 1],
    right = calibration.samples[index];
  const t =
    (1 / kelvin - 1 / left.temperatureKelvin) /
    (1 / right.temperatureKelvin - 1 / left.temperatureKelvin);
  let gains = left.cameraGains.map((gain, i) => gain + t * (right.cameraGains[i] - gain));
  if (tint === undefined && [...left.cameraGains, ...right.cameraGains].some((v) => v <= 0))
    throw new Error("此色温超出相机的可标定范围");
  if (tint !== undefined) {
    if (
      !left.cameraNeutral ||
      !right.cameraNeutral ||
      !left.tintDirection ||
      !right.tintDirection ||
      !calibration.asShotGains
    )
      throw new Error("色调校准数据不完整");
    const delta = tint - (calibration.asShotTint ?? 0);
    const camera = left.cameraNeutral.map((v, i) => {
      const a = v + delta * left.tintDirection![i];
      const b = right.cameraNeutral![i] + delta * right.tintDirection![i];
      return a + (b - a) * t;
    });
    if (camera.some((v) => !Number.isFinite(v) || v <= 0))
      throw new Error("此色温与色调组合超出相机的可标定范围");
    gains = camera.map(
      (v, i) => camera[1] / v / (calibration.asShotGains![i] / calibration.asShotGains![1]),
    );
  }
  const matrix = new Float32Array(9);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      for (let k = 0; k < 3; k++)
        matrix[col * 3 + row] +=
          calibration.cameraToWorking[row][k] * gains[k] * calibration.workingToCamera[k][col];
    }
  }
  return matrix;
}
