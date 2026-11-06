import { hslToRgb } from "./color-mixer";

export const gradingRanges = [
  { key: "shadows", label: "阴影" },
  { key: "midtones", label: "中间调" },
  { key: "highlights", label: "高光" },
  { key: "global", label: "全局" },
] as const;
export type GradingRange = (typeof gradingRanges)[number]["key"];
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
export function resolveGrading(value?: GradingSettings): GradingSettings {
  return {
    enabled: value?.enabled ?? true,
    amount: value?.amount ?? 100,
    blending: value?.blending ?? 50,
    balance: value?.balance ?? 0,
    ...Object.fromEntries(
      gradingRanges.map(({ key }) => [key, { ...neutralGrade(), ...value?.[key] }]),
    ),
  } as GradingSettings;
}
export function validateGrading(value: GradingSettings) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("无效的颜色分级参数");
  const keys = ["enabled", "amount", "blending", "balance", ...gradingRanges.map(({ key }) => key)];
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
  for (const { key } of gradingRanges) {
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
export const hasGrade = (grade: ColorGrade) => grade.saturation !== 0 || grade.luminance !== 0;
export const hasGradingEdits = (value?: GradingSettings) =>
  Boolean(
    value &&
    (!value.enabled ||
      value.amount !== 100 ||
      value.blending !== 50 ||
      value.balance !== 0 ||
      gradingRanges.some(({ key }) => Object.values(value[key]).some((v) => v !== 0))),
  );
export const hasActiveGrading = (value?: GradingSettings) =>
  Boolean(
    value?.enabled && value.amount > 0 && gradingRanges.some(({ key }) => hasGrade(value[key])),
  );
export const sameGrading = (a?: GradingSettings, b?: GradingSettings) =>
  JSON.stringify(resolveGrading(a)) === JSON.stringify(resolveGrading(b));
const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const luma = (rgb: readonly number[]) => rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;

/** Display-referred luminance zones; positive balance extends highlights. */
export function gradingWeights(y: number, blending: number, balance: number) {
  const position = clamp(y + balance * 0.0025);
  const width = 0.18 + blending * 0.0027;
  const weights = [0, 0.5, 1].map((center) => Math.exp(-0.5 * ((position - center) / width) ** 2));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
}

/** Precompute tint vectors once per frame, shared equations with GLSL and Rust. */
export function createGrader(settings: GradingSettings) {
  const grades = gradingRanges.map(({ key }) => settings[key]);
  const tints = grades.map((grade) => {
    const rgb = hslToRgb(grade.hue, 1, 0.5);
    const y = luma(rgb);
    return rgb.map((c) => ((c - y) * grade.saturation) / 100);
  });
  return (rgb: readonly number[]): number[] => {
    const y = luma(rgb);
    const weights = [...gradingWeights(y, settings.blending, settings.balance), 1];
    const lum = clamp(
      grades.reduce((sum, grade, i) => sum + (weights[i] * grade.luminance) / 100, 0),
      -1,
      1,
    );
    const target = y + lum * 0.5 * (lum >= 0 ? 1 - y : y);
    const tintScale = 2 * target * (1 - target);
    const colored = rgb.map((c, channel) => {
      const base = y > 1e-7 ? (c * target) / y : target;
      return base + tintScale * tints.reduce((sum, tint, i) => sum + tint[channel] * weights[i], 0);
    });
    let gamut = 1;
    for (const c of colored) {
      const d = c - target;
      if (d > 0) gamut = Math.min(gamut, (1 - target) / d);
      if (d < 0) gamut = Math.min(gamut, -target / d);
    }
    return colored.map((c, i) =>
      clamp(rgb[i] + ((target + (c - target) * gamut - rgb[i]) * settings.amount) / 100),
    );
  };
}
export function applyBitmapGrading(pixels: Uint8ClampedArray, settings?: GradingSettings) {
  if (!settings || !hasActiveGrading(settings)) return;
  const grade = createGrader(settings);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const result = grade([pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255]);
    for (let c = 0; c < 3; c++) pixels[i + c] = result[c] * 255;
  }
}
