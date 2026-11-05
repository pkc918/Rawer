import type { PhotoAdjustments } from "@/features/projects/types";

export const adjustmentDefaults = {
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
} as const;
export type AdjustmentKey = keyof typeof adjustmentDefaults;

/** Shared v1 parameter boundary for manual edits, native IPC and future Agent tools. */
export function engineAdjustments(values?: PhotoAdjustments) {
  const result = { engineVersion: values?.engineVersion ?? 1, ...adjustmentDefaults, ...values };
  if (result.engineVersion !== 1) throw new Error("照片使用了暂不支持的调色引擎版本");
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
    (Object.keys(adjustmentDefaults) as AdjustmentKey[]).every(
      (key) => (a[key] ?? 0) === (b[key] ?? 0),
    )
  );
}

export function hasAdjustments(values?: PhotoAdjustments): boolean {
  return (Object.keys(adjustmentDefaults) as AdjustmentKey[]).some(
    (key) => (values?.[key] ?? 0) !== 0,
  );
}
