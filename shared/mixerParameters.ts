export const mixerColorKeys = [
  "red",
  "orange",
  "yellow",
  "green",
  "aqua",
  "blue",
  "purple",
  "magenta",
] as const;
export type MixerColor = (typeof mixerColorKeys)[number];
export const mixerAxes = ["hue", "saturation", "luminance"] as const;
export type MixerAxis = (typeof mixerAxes)[number];
export type ColorMix = Record<MixerAxis, number>;
export type MixerSettings = { enabled: boolean } & Record<MixerColor, ColorMix>;
export type MixerChanges = { enabled?: boolean } & Partial<Record<MixerColor, Partial<ColorMix>>>;
export const neutralMix = (): ColorMix => ({ hue: 0, saturation: 0, luminance: 0 });
export function resolveMixer(value?: MixerSettings): MixerSettings {
  return {
    enabled: value?.enabled ?? true,
    ...Object.fromEntries(mixerColorKeys.map((key) => [key, { ...neutralMix(), ...value?.[key] }])),
  } as MixerSettings;
}
export function validateMixer(value: MixerSettings) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("无效的混色器参数");
  if (
    Object.keys(value).some(
      (key) => key !== "enabled" && !mixerColorKeys.includes(key as MixerColor),
    )
  )
    throw new Error("不支持的混色器色域");
  if (typeof value.enabled !== "boolean") throw new Error("混色器启用状态必须是布尔值");
  for (const key of mixerColorKeys) {
    const mix = value[key];
    if (!mix || Object.keys(mix).some((axis) => !mixerAxes.includes(axis as MixerAxis)))
      throw new Error("无效的混色器色域参数");
    for (const axis of mixerAxes)
      if (!Number.isFinite(mix[axis]) || Math.abs(mix[axis]) > 100)
        throw new Error("混色器参数必须在 -100 到 100 之间");
  }
}

/** Reject invalid color bands and require at least one axis or enabled-state edit. */
export function isMixerChanges(value: unknown): value is MixerChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  let changed = false;
  for (const [key, patch] of Object.entries(value)) {
    if (key === "enabled") {
      if (typeof patch !== "boolean") return false;
      changed = true;
      continue;
    }
    if (
      !mixerColorKeys.includes(key as MixerColor) ||
      !patch ||
      typeof patch !== "object" ||
      Array.isArray(patch)
    )
      return false;
    for (const [axis, parameter] of Object.entries(patch)) {
      if (
        !mixerAxes.includes(axis as MixerAxis) ||
        typeof parameter !== "number" ||
        !Number.isFinite(parameter) ||
        Math.abs(parameter) > 100
      )
        return false;
      changed = true;
    }
  }
  return changed;
}

export function mergeMixerChanges(previous: MixerSettings, changes: MixerChanges): MixerSettings;
export function mergeMixerChanges(previous: MixerChanges, changes: MixerChanges): MixerChanges;
/** Preserve unspecified axes, including while the mixer is disabled. */
export function mergeMixerChanges(previous: MixerChanges, changes: MixerChanges): MixerChanges {
  const next = { ...previous };
  if (changes.enabled !== undefined) next.enabled = changes.enabled;
  for (const key of mixerColorKeys) {
    if (changes[key]) next[key] = { ...previous[key], ...changes[key] };
  }
  return structuredClone(next);
}
