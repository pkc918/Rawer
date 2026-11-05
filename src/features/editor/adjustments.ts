import type { PhotoAdjustments } from "@/features/projects/types";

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
    if (!Number.isFinite(value) || Math.abs(value) > max)
      throw new Error(`调色参数 ${key} 必须在 -${max} 到 ${max} 之间`);
  }
  return result;
}

export function sameAdjustments(a: PhotoAdjustments, b: PhotoAdjustments): boolean {
  return (
    (a.engineVersion ?? 1) === (b.engineVersion ?? 1) &&
    a.temperatureKelvin === b.temperatureKelvin &&
    (Object.keys(adjustmentDefaults) as AdjustmentKey[]).every(
      (key) => (a[key] ?? 0) === (b[key] ?? 0),
    )
  );
}

export function hasAdjustments(values?: PhotoAdjustments): boolean {
  return (
    values?.temperatureKelvin !== undefined ||
    (Object.keys(adjustmentDefaults) as AdjustmentKey[]).some((key) => (values?.[key] ?? 0) !== 0)
  );
}
