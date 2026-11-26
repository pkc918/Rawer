import { isColorChanges, type ColorChanges } from "@rawer/shared";
import type { ColorParameters } from "./editor-parameters";

/** Apply tool edits with the same units and white-balance reset behavior as ColorPanel. */
export function applyColorChanges(
  current: ColorParameters,
  defaults: ColorParameters,
  changes: ColorChanges,
): ColorParameters {
  if (!isColorChanges(changes)) throw new Error("无效的颜色参数");
  const relative = changes.temperature !== undefined || changes.tint !== undefined;
  const absolute = changes.temperatureKelvin !== undefined || changes.tintAbsolute !== undefined;
  if (
    (relative && current.temperatureScale !== "relative") ||
    (absolute && current.temperatureScale !== "kelvin")
  )
    throw new Error("颜色参数的白平衡单位与照片类型不匹配");
  const next = { ...current };
  if (changes.resetWhiteBalance) {
    next.whiteBalance = defaults.whiteBalance;
    next.temperature = defaults.temperature;
    next.tint = defaults.tint;
    next.legacyWhiteBalance = undefined;
  }
  if (relative || absolute) {
    next.whiteBalance = "custom";
    next.legacyWhiteBalance = undefined;
    next.temperature = changes.temperature ?? changes.temperatureKelvin ?? next.temperature;
    next.tint = changes.tint ?? changes.tintAbsolute ?? next.tint;
  }
  if (changes.saturation !== undefined) next.saturation = changes.saturation;
  if (changes.vibrance !== undefined) next.vibrance = changes.vibrance;
  return next;
}
