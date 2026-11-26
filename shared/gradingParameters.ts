export const gradingRangeKeys = ["shadows", "midtones", "highlights", "global"] as const;
export type GradingRange = (typeof gradingRangeKeys)[number];
export type ColorGrade = { hue: number; saturation: number; luminance: number };
export type GradingSettings = {
  enabled: boolean;
  amount: number;
  blending: number;
  balance: number;
} & Record<GradingRange, ColorGrade>;
export type GradingChanges = Partial<
  Pick<GradingSettings, "enabled" | "amount" | "blending" | "balance">
> &
  Partial<Record<GradingRange, Partial<ColorGrade>>>;
export const neutralGrade = (): ColorGrade => ({ hue: 0, saturation: 0, luminance: 0 });
export const gradingLimits = {
  amount: [0, 100],
  blending: [0, 100],
  balance: [-100, 100],
} as const;
export const gradeLimits = { hue: [0, 359], saturation: [0, 100], luminance: [-100, 100] } as const;
export function resolveGrading(value?: GradingSettings): GradingSettings {
  return {
    enabled: value?.enabled ?? true,
    amount: value?.amount ?? 100,
    blending: value?.blending ?? 50,
    balance: value?.balance ?? 0,
    ...Object.fromEntries(
      gradingRangeKeys.map((key) => [key, { ...neutralGrade(), ...value?.[key] }]),
    ),
  } as GradingSettings;
}
export function validateGrading(value: GradingSettings) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("无效的颜色分级参数");
  const keys = ["enabled", "amount", "blending", "balance", ...gradingRangeKeys];
  if (Object.keys(value).some((key) => !keys.includes(key)))
    throw new Error("不支持的颜色分级参数");
  if (typeof value.enabled !== "boolean") throw new Error("颜色分级启用状态必须是布尔值");
  const check = (n: number, min: number, max: number) => {
    if (!Number.isFinite(n) || n < min || n > max)
      throw new Error(`颜色分级参数必须在 ${min} 到 ${max} 之间`);
  };
  check(value.amount, 0, 100);
  check(value.blending, 0, 100);
  check(value.balance, -100, 100);
  for (const key of gradingRangeKeys) {
    const grade = value[key];
    if (
      !grade ||
      typeof grade !== "object" ||
      Array.isArray(grade) ||
      Object.keys(grade).some((axis) => !["hue", "saturation", "luminance"].includes(axis))
    )
      throw new Error("无效的颜色分级范围参数");
    check(grade.hue, 0, 359);
    check(grade.saturation, 0, 100);
    check(grade.luminance, -100, 100);
  }
}

export function isGradingChanges(value: unknown): value is GradingChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  let changed = false;
  const valid = (n: unknown, limits: readonly [number, number]) =>
    typeof n === "number" && Number.isFinite(n) && n >= limits[0] && n <= limits[1];
  for (const [key, patch] of Object.entries(value)) {
    if (key === "enabled") {
      if (typeof patch !== "boolean") return false;
      changed = true;
    } else if (Object.prototype.hasOwnProperty.call(gradingLimits, key)) {
      if (!valid(patch, gradingLimits[key as keyof typeof gradingLimits])) return false;
      changed = true;
    } else {
      if (
        !gradingRangeKeys.includes(key as GradingRange) ||
        !patch ||
        typeof patch !== "object" ||
        Array.isArray(patch)
      )
        return false;
      for (const [axis, n] of Object.entries(patch)) {
        if (
          !Object.prototype.hasOwnProperty.call(gradeLimits, axis) ||
          !valid(n, gradeLimits[axis as keyof typeof gradeLimits])
        )
          return false;
        changed = true;
      }
    }
  }
  return changed;
}
export function mergeGradingChanges(
  previous: GradingSettings,
  changes: GradingChanges,
): GradingSettings;
export function mergeGradingChanges(
  previous: GradingChanges,
  changes: GradingChanges,
): GradingChanges;
export function mergeGradingChanges(
  previous: GradingChanges,
  changes: GradingChanges,
): GradingChanges {
  const next = { ...previous, ...changes };
  for (const key of gradingRangeKeys)
    if (changes[key]) next[key] = { ...previous[key], ...changes[key] };
  return structuredClone(next);
}
