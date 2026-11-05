export const mixerColors = [
  { key: "red", label: "红色", hue: 0, color: "#e76a68" },
  { key: "orange", label: "橙色", hue: 30, color: "#e9a35e" },
  { key: "yellow", label: "黄色", hue: 60, color: "#dac85a" },
  { key: "green", label: "绿色", hue: 120, color: "#6cb67a" },
  { key: "aqua", label: "青色", hue: 180, color: "#5bbcb9" },
  { key: "blue", label: "蓝色", hue: 240, color: "#6486d6" },
  { key: "purple", label: "紫色", hue: 270, color: "#9b78ce" },
  { key: "magenta", label: "洋红色", hue: 300, color: "#cd77b4" },
] as const;
export type MixerColor = (typeof mixerColors)[number]["key"];
export type MixerColorSample = { color: MixerColor };
export const mixerAxes = ["hue", "saturation", "luminance"] as const;
export type MixerAxis = (typeof mixerAxes)[number];
export const mixerAxisLabels = { hue: "色相", saturation: "饱和度", luminance: "明亮度" };
export type ColorMix = Record<MixerAxis, number>;
export type MixerSettings = { enabled: boolean } & Record<MixerColor, ColorMix>;
export type MixerChanges = { enabled?: boolean } & Partial<Record<MixerColor, Partial<ColorMix>>>;
export const neutralMix = (): ColorMix => ({ hue: 0, saturation: 0, luminance: 0 });
export function resolveMixer(value?: MixerSettings): MixerSettings {
  return {
    enabled: value?.enabled ?? true,
    ...Object.fromEntries(
      mixerColors.map(({ key }) => [key, { ...neutralMix(), ...value?.[key] }]),
    ),
  } as MixerSettings;
}
export function validateMixer(value: MixerSettings) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("无效的混色器参数");
  if (
    Object.keys(value).some((key) => key !== "enabled" && !mixerColors.some((c) => c.key === key))
  )
    throw new Error("不支持的混色器色域");
  if (typeof value.enabled !== "boolean") throw new Error("混色器启用状态必须是布尔值");
  for (const { key } of mixerColors) {
    const mix = value[key];
    if (!mix || Object.keys(mix).some((axis) => !mixerAxes.includes(axis as MixerAxis)))
      throw new Error("无效的混色器色域参数");
    for (const axis of mixerAxes)
      if (!Number.isFinite(mix[axis]) || Math.abs(mix[axis]) > 100)
        throw new Error("混色器参数必须在 -100 到 100 之间");
  }
}
export const hasColorMix = (mix: ColorMix) => mixerAxes.some((axis) => mix[axis] !== 0);
export const hasMixerEdits = (value?: MixerSettings) =>
  Boolean(value && mixerColors.some(({ key }) => hasColorMix(value[key])));
export const hasActiveMixer = (value?: MixerSettings) =>
  value?.enabled !== false && hasMixerEdits(value);
export const sameMixer = (a?: MixerSettings, b?: MixerSettings) =>
  JSON.stringify(resolveMixer(a)) === JSON.stringify(resolveMixer(b));

/** Smooth adjacent bands, evaluated from input hue once. Wrap red through 360°. */
export function mixerWeights(hue: number): number[] {
  const h = ((hue % 360) + 360) % 360;
  const upper = mixerColors.findIndex((c) => c.hue > h);
  const index = upper < 0 ? mixerColors.length - 1 : upper - 1;
  const next = (index + 1) % mixerColors.length;
  const t =
    (h - mixerColors[index].hue) / ((next ? mixerColors[next].hue : 360) - mixerColors[index].hue);
  const blend = t * t * (3 - 2 * t);
  return mixerColors.map((_, i) => (i === index ? 1 - blend : i === next ? blend : 0));
}
export function rgbToHsl(rgb: readonly number[]): [number, number, number] {
  const [r, g, b] = rgb;
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    d = hi - lo,
    l = (hi + lo) / 2;
  if (d < 1e-7) return [0, 0, l];
  const h = hi === r ? (g - b) / d : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(((h * 60) % 360) + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}
export function hslToRgb(h: number, s: number, l: number): number[] {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  return [0, 8, 4]
    .map((offset) => {
      const k = (offset + h / 30) % 12;
      return l - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    })
    .map((v) => Math.max(0, Math.min(1, v)));
}
/** SDR sRGB HSL mixer, shared equations with Rust export and GLSL preview. */
export function mixColor(rgb: readonly number[], settings: MixerSettings): number[] {
  const [h, s, l] = rgbToHsl(rgb);
  if (s < 1e-7) return [...rgb];
  const weights = mixerWeights(h);
  const delta = mixerAxes.map((axis) =>
    mixerColors.reduce((v, { key }, i) => v + weights[i] * settings[key][axis], 0),
  );
  const hue = (h + delta[0] * 0.3 + 360) % 360;
  const saturation = Math.max(0, Math.min(1, s * (1 + delta[1] / 100)));
  // Fade near neutral to avoid tinting gray noise; endpoints keep black/white stable.
  const lightness = Math.max(
    0,
    Math.min(1, l + (delta[2] / 100) * 0.5 * (4 * l * (1 - l)) * Math.min(1, s * 4)),
  );
  return hslToRgb(hue, saturation, lightness);
}
export function applyBitmapMixer(pixels: Uint8ClampedArray, settings?: MixerSettings) {
  if (!settings || !hasActiveMixer(settings)) return;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const result = mixColor([pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255], settings);
    for (let c = 0; c < 3; c++) pixels[i + c] = result[c] * 255;
  }
}
export function targetMixer(
  settings: MixerSettings,
  axis: MixerAxis,
  weights: readonly number[],
  delta: number,
): MixerSettings {
  const next = resolveMixer(settings);
  for (const [index, { key }] of mixerColors.entries()) {
    const weight = weights[index];
    next[key][axis] = Math.max(
      -100,
      Math.min(100, Math.round(settings[key][axis] + delta * weight)),
    );
  }
  return next;
}
export function mixerGradient(key: MixerColor, axis: MixerAxis) {
  const c = mixerColors.find((c) => c.key === key)!;
  if (axis === "hue")
    return `linear-gradient(to right, hsl(${c.hue - 30} 70% 60%), ${c.color}, hsl(${c.hue + 30} 70% 60%))`;
  if (axis === "saturation")
    return `linear-gradient(to right, #a1a1aa, ${c.color}, hsl(${c.hue} 100% 50%))`;
  return `linear-gradient(to right, #27272a, ${c.color}, #fafafa)`;
}
