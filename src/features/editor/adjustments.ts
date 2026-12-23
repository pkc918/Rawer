import { defaultMasks, sameMasks, validateMasks } from "./masks";
import { hasRetouch, resolveRetouch, validateRetouch } from "./retouch";
import { hasGeometry, sameGeometry, validateGeometry } from "./geometry";
import { validateCrop, sameCrop, hasCrop } from "./crop";
import { hasCalibrationEdits, sameCalibration, validateCalibration } from "./calibration";
import { validateLensBlur, sameLensBlur, hasLensBlurEdits } from "./lens-blur";
import { validateOptics, sameOptics, hasOpticsEdits } from "./optics";
import { sameDetails, hasDetailEdits, validateDetails } from "./details";
import { hasGradingEdits, sameGrading, validateGrading } from "./color-grading";
import type { PhotoAdjustments } from "@/features/projects/types";
import { hasCurves, sameCurves, validateCurves } from "./curves";
import { hasMixerEdits, sameMixer, validateMixer } from "./color-mixer";

export const adjustmentDefaults = Object.freeze({
  exposure: 0,
  contrast: 0,
  saturation: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  texture: 0,
  clarity: 0,
  dehaze: 0,
  vignette: 0,
  grain: 0,
  grainSize: 25,
  grainRoughness: 50,
} as const);
export type AdjustmentKey = keyof typeof adjustmentDefaults;

/** Fill only this photo's missing controls. Never merge with the previous photo. */
export function resolveAdjustments(values?: Partial<PhotoAdjustments>) {
  const result = { engineVersion: values?.engineVersion ?? 1, ...adjustmentDefaults, ...values };
  result.engineVersion = values?.engineVersion ?? 1;
  for (const key of Object.keys(adjustmentDefaults) as AdjustmentKey[]) {
    result[key] = values?.[key] ?? adjustmentDefaults[key];
  }
  return result;
}

/** Shared v1 parameter boundary for manual edits, native IPC and future Agent tools. */
export function engineAdjustments(values?: PhotoAdjustments) {
  const result = resolveAdjustments(values);
  if (result.engineVersion !== 1) throw new Error("照片使用了暂不支持的调色引擎版本");
  if (result.masks !== undefined) validateMasks(result.masks);
  if (result.geometry !== undefined) validateGeometry(result.geometry);
  if (result.crop !== undefined) validateCrop(result.crop);
  if (result.retouch !== undefined) validateRetouch(result.retouch);
  if (result.blemishes !== undefined) validateRetouch(result.blemishes);
  if (result.lensBlur !== undefined) validateLensBlur(result.lensBlur);
  if (result.optics !== undefined) validateOptics(result.optics);
  if (result.details !== undefined) validateDetails(result.details);
  if (result.curves !== undefined) validateCurves(result.curves);
  if (result.calibration !== undefined) validateCalibration(result.calibration);
  if (result.grading !== undefined) validateGrading(result.grading);
  if (result.mixer !== undefined) validateMixer(result.mixer);
  if (
    result.tintAbsolute !== undefined &&
    (!Number.isFinite(result.tintAbsolute) || Math.abs(result.tintAbsolute) > 150)
  )
    throw new Error("色调必须在 -150 到 150 之间");
  if (
    result.temperatureKelvin !== undefined &&
    (!Number.isFinite(result.temperatureKelvin) ||
      result.temperatureKelvin < 2000 ||
      result.temperatureKelvin > 50000)
  )
    throw new Error("色温必须在 2000 到 50000 K 之间");
  for (const key of Object.keys(adjustmentDefaults) as AdjustmentKey[]) {
    const value = result[key];
    const max = key === "exposure" ? 5 : 100;
    const min = key === "grain" || key === "grainSize" || key === "grainRoughness" ? 0 : -max;
    if (!Number.isFinite(value) || value < min || value > max)
      throw new Error(`调色参数 ${key} 必须在 ${min} 到 ${max} 之间`);
  }
  return result;
}

export function sameAdjustments(a: PhotoAdjustments, b: PhotoAdjustments): boolean {
  return (
    (a.engineVersion ?? 1) === (b.engineVersion ?? 1) &&
    a.temperatureKelvin === b.temperatureKelvin &&
    a.tintAbsolute === b.tintAbsolute &&
    sameCrop(a.crop, b.crop) &&
    sameGeometry(a.geometry, b.geometry) &&
    sameCurves(a.curves, b.curves) &&
    sameMixer(a.mixer, b.mixer) &&
    sameGrading(a.grading, b.grading) &&
    sameCalibration(a.calibration, b.calibration) &&
    sameDetails(a.details, b.details) &&
    sameOptics(a.optics, b.optics) &&
    sameLensBlur(a.lensBlur, b.lensBlur) &&
    sameMasks(a.masks ?? defaultMasks, b.masks ?? defaultMasks) &&
    (a.retouch === b.retouch ||
      JSON.stringify(resolveRetouch(a.retouch)) === JSON.stringify(resolveRetouch(b.retouch))) &&
    (a.blemishes === b.blemishes ||
      JSON.stringify(resolveRetouch(a.blemishes)) ===
        JSON.stringify(resolveRetouch(b.blemishes))) &&
    (Object.keys(adjustmentDefaults) as AdjustmentKey[]).every(
      (key) => (a[key] ?? adjustmentDefaults[key]) === (b[key] ?? adjustmentDefaults[key]),
    )
  );
}

export function hasAdjustments(values?: PhotoAdjustments): boolean {
  return (
    values?.temperatureKelvin !== undefined ||
    values?.tintAbsolute !== undefined ||
    hasCrop(values?.crop) ||
    hasGeometry(values?.geometry) ||
    hasCurves(values?.curves) ||
    hasMixerEdits(values?.mixer) ||
    hasGradingEdits(values?.grading) ||
    hasCalibrationEdits(values?.calibration) ||
    hasDetailEdits(values?.details) ||
    hasOpticsEdits(values?.optics) ||
    hasLensBlurEdits(values?.lensBlur) ||
    Boolean(values?.masks?.items.length) ||
    hasRetouch(values?.retouch) ||
    hasRetouch(values?.blemishes) ||
    (Object.keys(adjustmentDefaults) as AdjustmentKey[]).some(
      (key) => key !== "grainSize" && key !== "grainRoughness" && (values?.[key] ?? 0) !== 0,
    )
  );
}
