import { calibrationKeys, resolveCalibration, type CalibrationSettings } from "@rawer/shared";
export {
  calibrationKeys,
  resolveCalibration,
  validateCalibration,
  type CalibrationKey,
  type CalibrationSettings,
  type CalibrationChanges,
} from "@rawer/shared";
import { hslToRgb } from "./color-mixer";

export const hasCalibrationEdits = (value?: CalibrationSettings) =>
  Boolean(value && (!value.enabled || calibrationKeys.some((key) => value[key] !== 0)));
export const hasActiveCalibration = (value?: CalibrationSettings) =>
  Boolean(value?.enabled && calibrationKeys.some((key) => value[key] !== 0));
export const sameCalibration = (a?: CalibrationSettings, b?: CalibrationSettings) =>
  JSON.stringify(resolveCalibration(a)) === JSON.stringify(resolveCalibration(b));
const weights = [0.2126, 0.7152, 0.0722];
const luma = (c: readonly number[]) => c.reduce((sum, v, i) => sum + v * weights[i], 0);
const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Column-major linear-sRGB primary transform. Neutral axis and luminance stay fixed.
 * Rawer creative calibration, not Adobe's proprietary camera-profile algorithm. */
export function calibrationMatrix(settings: CalibrationSettings): Float32Array {
  const primaries = ["red", "green", "blue"] as const;
  const delta = primaries.map((key, col) => {
    const rgb = hslToRgb((col * 120 + settings[`${key}Hue`] * 0.3 + 360) % 360, 1, 0.5);
    const y = luma(rgb),
      saturation = 1 + settings[`${key}Saturation`] / 100;
    return rgb.map((v, row) => weights[col] + (v - y) * saturation - Number(row === col));
  });
  return Float32Array.from(
    primaries.flatMap((_, col) =>
      weights.map(
        (__, row) =>
          Number(row === col) +
          delta[col][row] -
          delta.reduce((sum, d) => sum + d[row], 0) * weights[col],
      ),
    ),
  );
}

/** Shared equations with Rust and GLSL; gamut compression preserves hue and luma. */
export function createCalibrator(settings: CalibrationSettings) {
  const matrix = calibrationMatrix(settings);
  const active = hasActiveCalibration(settings);
  return (input: readonly number[]) => {
    if (!active) return [...input];
    const c = input.map(decode),
      y = luma(c);
    const t = Math.max(0, Math.min(1, y / 0.25));
    const tint = (settings.shadowTint / 100) * 0.12 * y * (1 - t * t * (3 - 2 * t));
    const direction = [1, -(weights[0] + weights[2]) / weights[1], 1];
    const colored = weights.map(
      (_, row) =>
        c.reduce((sum, v, col) => sum + matrix[col * 3 + row] * v, 0) + tint * direction[row],
    );
    let gamut = 1;
    for (const v of colored) {
      const d = v - y;
      if (d > 0) gamut = Math.min(gamut, (1 - y) / d);
      if (d < 0) gamut = Math.min(gamut, -y / d);
    }
    return colored.map((v) => encode(Math.max(0, Math.min(1, y + (v - y) * gamut))));
  };
}
export function applyBitmapCalibration(pixels: Uint8ClampedArray, settings?: CalibrationSettings) {
  if (!settings || !hasActiveCalibration(settings)) return;
  const calibrate = createCalibrator(settings);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const c = calibrate([pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255]);
    for (let channel = 0; channel < 3; channel++) pixels[i + channel] = c[channel] * 255;
  }
}
