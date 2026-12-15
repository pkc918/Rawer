import type { LightParameters } from "./lightParameters.ts";
import { isColorChanges, type ColorParameters } from "./colorParameters.ts";
import { isEffectsChanges, type EffectsParameters } from "./effectsParameters.ts";
import { validateCurves, isCurveChanges, type CurveSettings } from "./curveParameters.ts";
import { validateMixer, isMixerChanges, type MixerSettings } from "./mixerParameters.ts";
import { validateGrading, isGradingChanges, type GradingSettings } from "./gradingParameters.ts";
import { validateDetails, isDetailChanges, type DetailSettings } from "./detailsParameters.ts";
import { validateOptics, isOpticsChanges, type OpticsSettings } from "./opticsParameters.ts";
import {
  validateLensBlur,
  isLensBlurChanges,
  type LensBlurSettings,
} from "./lensBlurParameters.ts";
import {
  validateCalibration,
  isCalibrationChanges,
  type CalibrationSettings,
} from "./calibrationParameters.ts";
import { isCropSettings, type CropSettings } from "./cropParameters.ts";
import { isGeometrySettings, type GeometrySettings } from "./geometryParameters.ts";
import {
  isAgentRemovalChanges,
  isAgentRemovalPreview,
  type AgentRemovalPreview,
} from "./removalParameters.ts";
import type { AgentParameterChanges, AgentPreviewChanges } from "./agentProtocol.ts";
import { isAgentMaskChanges, isAgentMaskPreview, type AgentMaskPreview } from "./maskParameters.ts";
import { isAgentPhotoAnalysis, type AgentPhotoAnalysis } from "./photoAnalysis.ts";

export type AgentPhotoParameters = {
  light: LightParameters;
  color: ColorParameters;
  effects: EffectsParameters;
  curves: CurveSettings;
  mixer: MixerSettings;
  grading: GradingSettings;
  details: DetailSettings;
  optics: OpticsSettings;
  lensBlur: LensBlurSettings;
  calibration: CalibrationSettings;
  crop: CropSettings;
};
export const MAX_AGENT_PREVIEW_BYTES = 2 * 1024 * 1024;
export const MAX_AGENT_PREVIEW_ROUNDS = 3;
export type AgentPhotoSnapshot = {
  isRaw: boolean;
  parameters: AgentPhotoParameters;
  /** Aspect ratio of the full frame before orientation and crop. */
  sourceAspect?: number;
  geometry?: GeometrySettings;
  /** Effective frame when the geometry constraint changes the stored crop. */
  renderedCrop?: CropSettings;
  removal?: AgentRemovalPreview;
  masks?: AgentMaskPreview;
  analysis?: AgentPhotoAnalysis;
  image: { mimeType: "image/jpeg"; width: number; height: number; dataBase64: string };
};
const record = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === "object" && !Array.isArray(v));
const number = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export function isLightChanges(v: unknown): v is Partial<LightParameters> {
  return (
    record(v) &&
    Object.keys(v).length > 0 &&
    Object.entries(v).every(
      ([key, value]) =>
        ["exposure", "contrast", "highlights", "shadows", "whites", "blacks"].includes(key) &&
        number(value, key === "exposure" ? -5 : -100, key === "exposure" ? 5 : 100),
    )
  );
}
export function isAgentParameterChanges(v: unknown): v is AgentParameterChanges {
  const guards = {
    light: isLightChanges,
    color: isColorChanges,
    effects: isEffectsChanges,
    curves: isCurveChanges,
    mixer: isMixerChanges,
    grading: isGradingChanges,
    details: isDetailChanges,
    optics: isOpticsChanges,
    lensBlur: isLensBlurChanges,
    calibration: isCalibrationChanges,
    crop: isCropSettings,
    geometry: isGeometrySettings,
    removal: isAgentRemovalChanges,
    maskOperations: isAgentMaskChanges,
  };
  return (
    record(v) &&
    Object.keys(v).length > 0 &&
    Object.entries(v).every(
      ([key, value]) =>
        Object.prototype.hasOwnProperty.call(guards, key) &&
        guards[key as keyof typeof guards](value),
    )
  );
}
export function isAgentPreviewChanges(v: unknown): v is AgentPreviewChanges {
  if (!record(v)) return false;
  const { resolveUpright, ...changes } = v;
  return (
    isAgentParameterChanges(changes) &&
    (resolveUpright === undefined ||
      (resolveUpright === true &&
        changes.geometry !== undefined &&
        changes.geometry.upright !== "off" &&
        (changes.geometry.upright !== "guided" || (changes.geometry.guides?.length ?? 0) >= 2) &&
        changes.geometry.correction === undefined))
  );
}
export function isAgentPhotoParameters(v: unknown): v is AgentPhotoParameters {
  if (
    !record(v) ||
    Object.keys(v).length !== 11 ||
    !record(v.color) ||
    !isLightChanges(v.light) ||
    Object.keys(v.light).length !== 6 ||
    !isEffectsChanges(v.effects) ||
    Object.keys(v.effects).length !== 7
  )
    return false;
  const c = v.color;
  if (
    Object.keys(c).some(
      (k) =>
        ![
          "whiteBalance",
          "temperatureScale",
          "temperature",
          "tint",
          "vibrance",
          "saturation",
          "legacyWhiteBalance",
        ].includes(k),
    ) ||
    !["as-shot", "custom"].includes(String(c.whiteBalance)) ||
    !["kelvin", "relative"].includes(String(c.temperatureScale)) ||
    !number(c.saturation, -100, 100) ||
    !number(c.vibrance, -100, 100) ||
    !(
      c.temperature === null ||
      number(
        c.temperature,
        c.temperatureScale === "kelvin" ? 2000 : -100,
        c.temperatureScale === "kelvin" ? 50000 : 100,
      )
    ) ||
    !(c.tint === null || number(c.tint, -150, 150))
  )
    return false;
  if (c.temperatureScale === "relative" && (c.temperature === null || !number(c.tint, -100, 100)))
    return false;
  if (c.legacyWhiteBalance !== undefined) {
    const legacy = c.legacyWhiteBalance;
    if (
      !record(legacy) ||
      Object.keys(legacy).some(
        (k) => !["temperature", "tint", "temperatureKelvin", "tintAbsolute"].includes(k),
      ) ||
      !number(legacy.temperature, -100, 100) ||
      !number(legacy.tint, -100, 100) ||
      (legacy.temperatureKelvin !== undefined && !number(legacy.temperatureKelvin, 2000, 50000)) ||
      (legacy.tintAbsolute !== undefined && !number(legacy.tintAbsolute, -150, 150))
    )
      return false;
  }
  try {
    // Full component validators reject unknown keys and missing controls.
    validateCurves(v.curves as CurveSettings);
    validateMixer(v.mixer as MixerSettings);
    validateGrading(v.grading as GradingSettings);
    validateDetails(v.details as DetailSettings);
    validateOptics(v.optics as OpticsSettings);
    validateLensBlur(v.lensBlur as LensBlurSettings);
    validateCalibration(v.calibration as CalibrationSettings);
    return isCropSettings(v.crop);
  } catch {
    return false;
  }
}
export function isAgentPhotoSnapshot(v: unknown): v is AgentPhotoSnapshot {
  if (
    !record(v) ||
    Object.keys(v).some(
      (key) =>
        ![
          "image",
          "isRaw",
          "parameters",
          "sourceAspect",
          "geometry",
          "renderedCrop",
          "removal",
          "masks",
          "analysis",
        ].includes(key),
    ) ||
    (v.geometry !== undefined && !isGeometrySettings(v.geometry)) ||
    (v.renderedCrop !== undefined && !isCropSettings(v.renderedCrop)) ||
    (v.removal !== undefined && !isAgentRemovalPreview(v.removal)) ||
    (v.masks !== undefined && !isAgentMaskPreview(v.masks)) ||
    (v.analysis !== undefined && !isAgentPhotoAnalysis(v.analysis)) ||
    (v.sourceAspect !== undefined &&
      (typeof v.sourceAspect !== "number" ||
        !Number.isFinite(v.sourceAspect) ||
        v.sourceAspect <= 0)) ||
    typeof v.isRaw !== "boolean" ||
    !isAgentPhotoParameters(v.parameters) ||
    v.parameters.color.temperatureScale !== (v.isRaw ? "kelvin" : "relative") ||
    !record(v.image)
  )
    return false;
  const i = v.image;
  if (
    Object.keys(i).sort().join() !== "dataBase64,height,mimeType,width" ||
    i.mimeType !== "image/jpeg" ||
    typeof i.width !== "number" ||
    typeof i.height !== "number" ||
    !Number.isInteger(i.width) ||
    !number(i.width, 1, 1600) ||
    !Number.isInteger(i.height) ||
    !number(i.height, 1, 1600) ||
    typeof i.dataBase64 !== "string" ||
    i.dataBase64.length === 0 ||
    i.dataBase64.length > Math.ceil(MAX_AGENT_PREVIEW_BYTES / 3) * 4 ||
    i.dataBase64.length % 4 !== 0 ||
    !i.dataBase64.startsWith("/9j/") ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(i.dataBase64)
  )
    return false;
  return (
    v.analysis === undefined ||
    (v.analysis.frame.width === i.width && v.analysis.frame.height === i.height)
  );
}
