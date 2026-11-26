export const calibrationKeys = [
  "shadowTint",
  "redHue",
  "redSaturation",
  "greenHue",
  "greenSaturation",
  "blueHue",
  "blueSaturation",
] as const;
export type CalibrationKey = (typeof calibrationKeys)[number];
export type CalibrationSettings = { enabled: boolean } & Record<CalibrationKey, number>;
export type CalibrationChanges = Partial<CalibrationSettings>;
export function resolveCalibration(value?: CalibrationSettings): CalibrationSettings {
  return {
    enabled: value?.enabled ?? true,
    ...Object.fromEntries(calibrationKeys.map((key) => [key, value?.[key] ?? 0])),
  } as CalibrationSettings;
}
export function validateCalibration(value: CalibrationSettings) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (key) => key !== "enabled" && !calibrationKeys.includes(key as CalibrationKey),
    )
  )
    throw new Error("无效的校准参数");
  if (typeof value.enabled !== "boolean") throw new Error("校准启用状态必须是布尔值");
  for (const key of calibrationKeys)
    if (
      typeof value[key] !== "number" ||
      !Number.isFinite(value[key]) ||
      Math.abs(value[key]) > 100
    )
      throw new Error(`校准参数 ${key} 必须在 -100 到 100 之间`);
}

export function isCalibrationChanges(value: unknown): value is CalibrationChanges {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Object.keys(value).length ||
    Object.values(value).some((v) => v === undefined)
  )
    return false;
  try {
    validateCalibration({ ...resolveCalibration(), ...value });
    return true;
  } catch {
    return false;
  }
}
