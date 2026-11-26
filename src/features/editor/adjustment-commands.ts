import { resolveCalibration, validateCalibration, type CalibrationChanges } from "./calibration";
import type { EffectsChanges } from "@rawer/shared";
export type { EffectsChanges } from "@rawer/shared";
import { resolveLensBlur, validateLensBlur, type LensBlurChanges } from "./lens-blur";
import { resolveOptics, validateOptics, type OpticsChanges } from "./optics";
import { resolveDetails, validateDetails, type DetailChanges } from "./details";
import { resolveGrading, validateGrading, type GradingChanges } from "./color-grading";
import type { PhotoAdjustments } from "@/features/projects/types";
import { engineAdjustments } from "./adjustments";
import { resolveCurves, validateCurves, type CurveChanges } from "./curves";
import {
  mixerAxes,
  mixerColors,
  resolveMixer,
  validateMixer,
  type MixerChanges,
} from "./color-mixer";

export const lightKeys = [
  "exposure",
  "contrast",
  "highlights",
  "shadows",
  "whites",
  "blacks",
] as const;
export const colorKeys = [
  "temperature",
  "temperatureKelvin",
  "tint",
  "tintAbsolute",
  "vibrance",
  "saturation",
] as const;
export const effectsKeys = [
  "texture",
  "clarity",
  "dehaze",
  "vignette",
  "grain",
  "grainSize",
  "grainRoughness",
] as const;
export type LightChanges = Partial<Pick<PhotoAdjustments, (typeof lightKeys)[number]>>;
export type ColorChanges = Partial<Pick<PhotoAdjustments, (typeof colorKeys)[number]>>;
export type AdjustmentCommand =
  | { module: "light"; changes: LightChanges }
  | { module: "color"; changes: ColorChanges }
  | { module: "effects"; changes: EffectsChanges }
  | { module: "curves"; changes: CurveChanges }
  | { module: "mixer"; changes: MixerChanges }
  | { module: "grading"; changes: GradingChanges }
  | { module: "calibration"; changes: CalibrationChanges }
  | { module: "details"; changes: DetailChanges }
  | { module: "optics"; changes: OpticsChanges }
  | { module: "lensBlur"; changes: LensBlurChanges };

function changeModule(
  current: PhotoAdjustments | undefined,
  changes: object,
  keys: readonly string[],
) {
  // Runtime validation also protects calls from untyped Agent/tool JSON.
  for (const key of Object.keys(changes)) {
    if (!keys.includes(key)) throw new Error(`此组件不支持调色参数 ${key}`);
    const value: unknown = Reflect.get(changes, key);
    if (value !== undefined && typeof value !== "number")
      throw new Error(`调色参数 ${key} 必须是数值`);
  }
  return engineAdjustments({ exposure: 0, contrast: 0, saturation: 0, ...current, ...changes });
}

/** Pure, immutable module commands: UI and future Agent tools use the same boundary. */
export function changeLightAdjustments(
  current: PhotoAdjustments | undefined,
  changes: LightChanges,
) {
  return changeModule(current, changes, lightKeys);
}

export function changeColorAdjustments(
  current: PhotoAdjustments | undefined,
  changes: ColorChanges,
) {
  const next = { ...changes };
  // Absolute and legacy relative temperature are mutually exclusive on new edits.
  if (next.temperatureKelvin !== undefined) next.temperature = 0;
  else if (next.temperature !== undefined) next.temperatureKelvin = undefined;
  if (next.tintAbsolute !== undefined) next.tint = 0;
  else if (next.tint !== undefined) next.tintAbsolute = undefined;
  return changeModule(current, next, colorKeys);
}

export function changeEffectsAdjustments(
  current: PhotoAdjustments | undefined,
  changes: EffectsChanges,
) {
  return changeModule(current, changes, effectsKeys);
}

/** Curves have their own structured command; numeric modules cannot modify them. */
export function changeCurveAdjustments(
  current: PhotoAdjustments | undefined,
  changes: CurveChanges,
) {
  for (const key of Object.keys(changes))
    if (!["rgb", "red", "green", "blue", "parametric", "refineSaturation"].includes(key))
      throw new Error(`不支持的曲线参数 ${key}`);
  const previous = resolveCurves(current?.curves);
  const curves = {
    ...previous,
    ...changes,
    parametric: { ...previous.parametric, ...changes.parametric },
  };
  validateCurves(curves);
  return engineAdjustments({
    exposure: 0,
    contrast: 0,
    saturation: 0,
    ...current,
    curves: resolveCurves(curves),
  });
}

export function changeMixerAdjustments(
  current: PhotoAdjustments | undefined,
  changes: MixerChanges,
) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    throw new Error("无效的混色器修改");
  const mixer = resolveMixer(current?.mixer);
  for (const key of Object.keys(changes)) {
    if (key === "enabled") {
      if (typeof changes.enabled !== "boolean") throw new Error("混色器启用状态必须是布尔值");
      mixer.enabled = changes.enabled;
      continue;
    }
    const color = mixerColors.find((c) => c.key === key);
    if (!color) throw new Error(`不支持的混色器色域 ${key}`);
    const patch = changes[color.key];
    if (
      !patch ||
      typeof patch !== "object" ||
      Array.isArray(patch) ||
      Object.keys(patch).some((axis) => !mixerAxes.includes(axis as (typeof mixerAxes)[number]))
    )
      throw new Error("无效的混色器色域修改");
    mixer[color.key] = { ...mixer[color.key], ...patch };
  }
  validateMixer(mixer);
  return engineAdjustments({ exposure: 0, contrast: 0, saturation: 0, ...current, mixer });
}

export function changeGradingAdjustments(
  current: PhotoAdjustments | undefined,
  changes: GradingChanges,
) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    throw new Error("无效的颜色分级修改");
  const grading = resolveGrading(current?.grading);
  for (const [key, patch] of Object.entries(changes)) {
    if (["enabled", "amount", "blending", "balance"].includes(key)) {
      Reflect.set(grading, key, patch);
    } else if (["shadows", "midtones", "highlights", "global"].includes(key)) {
      if (!patch || typeof patch !== "object" || Array.isArray(patch))
        throw new Error("无效的颜色分级范围修改");
      Reflect.set(grading, key, { ...Reflect.get(grading, key), ...patch });
    } else throw new Error(`不支持的颜色分级参数 ${key}`);
  }
  validateGrading(grading);
  return engineAdjustments({ exposure: 0, contrast: 0, saturation: 0, ...current, grading });
}

export function changeCalibrationAdjustments(
  current: PhotoAdjustments | undefined,
  changes: CalibrationChanges,
) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    throw new Error("无效的校准修改");
  const calibration = { ...resolveCalibration(current?.calibration), ...changes };
  validateCalibration(calibration);
  return engineAdjustments({ exposure: 0, contrast: 0, saturation: 0, ...current, calibration });
}

export function changeDetailAdjustments(
  current: PhotoAdjustments | undefined,
  changes: DetailChanges,
) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    throw new Error("无效的细节修改");
  const details = { ...resolveDetails(current?.details), ...changes };
  validateDetails(details);
  return engineAdjustments({ exposure: 0, contrast: 0, saturation: 0, ...current, details });
}

export function changeOpticsAdjustments(
  current: PhotoAdjustments | undefined,
  changes: OpticsChanges,
) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    throw new Error("无效的光学修改");
  const optics = { ...resolveOptics(current?.optics), ...changes };
  validateOptics(optics);
  return engineAdjustments({ exposure: 0, contrast: 0, saturation: 0, ...current, optics });
}

export function changeLensBlurAdjustments(
  current: PhotoAdjustments | undefined,
  changes: LensBlurChanges,
) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    throw new Error("无效的镜头模糊修改");
  const lensBlur = { ...resolveLensBlur(current?.lensBlur), ...changes };
  validateLensBlur(lensBlur);
  // Own nested data so importing/pasting cannot mutate an existing history entry.
  return engineAdjustments({
    exposure: 0,
    contrast: 0,
    saturation: 0,
    ...current,
    lensBlur: structuredClone(lensBlur),
  });
}

/** Transport-neutral dispatcher. Persistence/history stay in the application layer. */
export function applyAdjustmentCommand(
  current: PhotoAdjustments | undefined,
  command: AdjustmentCommand,
) {
  switch (command.module) {
    case "light":
      return changeLightAdjustments(current, command.changes);
    case "color":
      return changeColorAdjustments(current, command.changes);
    case "effects":
      return changeEffectsAdjustments(current, command.changes);
    case "curves":
      return changeCurveAdjustments(current, command.changes);
    case "lensBlur":
      return changeLensBlurAdjustments(current, command.changes);
    case "optics":
      return changeOpticsAdjustments(current, command.changes);
    case "details":
      return changeDetailAdjustments(current, command.changes);
    case "calibration":
      return changeCalibrationAdjustments(current, command.changes);
    case "grading":
      return changeGradingAdjustments(current, command.changes);
    case "mixer":
      return changeMixerAdjustments(current, command.changes);
    default:
      throw new Error("不支持的调参组件");
  }
}
