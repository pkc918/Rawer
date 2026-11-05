import type { PhotoAdjustments } from "@/features/projects/types";
import { engineAdjustments } from "./adjustments";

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
export type EffectsChanges = Partial<Pick<PhotoAdjustments, (typeof effectsKeys)[number]>>;
export type AdjustmentCommand =
  | { module: "light"; changes: LightChanges }
  | { module: "color"; changes: ColorChanges }
  | { module: "effects"; changes: EffectsChanges };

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
  return changeModule(current, next, colorKeys);
}

export function changeEffectsAdjustments(
  current: PhotoAdjustments | undefined,
  changes: EffectsChanges,
) {
  return changeModule(current, changes, effectsKeys);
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
    default:
      throw new Error("不支持的调参组件");
  }
}
