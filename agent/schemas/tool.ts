import { isCalibrationChanges } from "@rawer/shared";
import { isLensBlurChanges, bokehShapes } from "@rawer/shared";
import { isOpticsChanges, opticsLimits, type OpticsKey } from "@rawer/shared";
import { isDetailChanges, detailLimits, type DetailKey } from "@rawer/shared";
import { isGradingChanges } from "@rawer/shared";
import { z } from "zod";
import {
  colorParameterRanges,
  isColorChanges,
  effectsParameterRanges,
  isEffectsChanges,
  isCurveChanges,
  isMixerChanges,
} from "@rawer/shared";

const level = z.number().finite().min(-100).max(100).optional();

export const photoAnalysisSchema = z.object({}).strict();

export const lightSchema = z
  .object({
    exposure: z.number().finite().min(-5).max(5).optional(),
    contrast: level,
    highlights: level,
    shadows: level,
    whites: level,
    blacks: level,
  })
  .strict()
  // 拒绝未包含任何亮度参数的空变更。
  .refine((value) => Object.keys(value).length > 0);

const colorNumber = (key: keyof typeof colorParameterRanges) => {
  const [min, max] = colorParameterRanges[key];
  return z.number().finite().min(min).max(max).optional();
};

export const colorSchema = z
  .object({
    temperature: colorNumber("temperature"),
    temperatureKelvin: colorNumber("temperatureKelvin"),
    tint: colorNumber("tint"),
    tintAbsolute: colorNumber("tintAbsolute"),
    vibrance: colorNumber("vibrance"),
    saturation: colorNumber("saturation"),
    resetWhiteBalance: z.literal(true).optional(),
  })
  .strict()
  .refine(isColorChanges);

const effectsNumber = (key: keyof typeof effectsParameterRanges) => {
  const [min, max] = effectsParameterRanges[key];
  return z.number().finite().min(min).max(max).optional();
};

export const effectsSchema = z
  .object({
    texture: effectsNumber("texture"),
    clarity: effectsNumber("clarity"),
    dehaze: effectsNumber("dehaze"),
    vignette: effectsNumber("vignette"),
    grain: effectsNumber("grain"),
    grainSize: effectsNumber("grainSize"),
    grainRoughness: effectsNumber("grainRoughness"),
  })
  .strict()
  .refine(isEffectsChanges);

const curvePointSchema = z
  .object({
    x: z.number().int().min(0).max(255),
    y: z.number().int().min(0).max(255),
  })
  .strict();
const curvePoints = z.array(curvePointSchema).min(2).max(32).optional();

export const curvesSchema = z
  .object({
    rgb: curvePoints,
    red: curvePoints,
    green: curvePoints,
    blue: curvePoints,
    parametric: z
      .object({
        shadows: level,
        darks: level,
        lights: level,
        highlights: level,
        splits: z.array(z.number().int().min(1).max(254)).length(3).optional(),
      })
      .strict()
      .optional(),
    refineSaturation: z.number().finite().min(0).max(100).optional(),
  })
  .strict()
  .refine(isCurveChanges);

const colorMixSchema = z
  .object({ hue: level, saturation: level, luminance: level })
  .strict()
  .optional();

export const mixerSchema = z
  .object({
    enabled: z.boolean().optional(),
    red: colorMixSchema,
    orange: colorMixSchema,
    yellow: colorMixSchema,
    green: colorMixSchema,
    aqua: colorMixSchema,
    blue: colorMixSchema,
    purple: colorMixSchema,
    magenta: colorMixSchema,
  })
  .strict()
  .refine(isMixerChanges);

const gradeSchema = z
  .object({
    hue: z.number().finite().min(0).max(359).optional(),
    saturation: z.number().finite().min(0).max(100).optional(),
    luminance: level,
  })
  .strict()
  .optional();
export const gradingSchema = z
  .object({
    enabled: z.boolean().optional(),
    amount: z.number().finite().min(0).max(100).optional(),
    blending: z.number().finite().min(0).max(100).optional(),
    balance: level,
    shadows: gradeSchema,
    midtones: gradeSchema,
    highlights: gradeSchema,
    global: gradeSchema,
  })
  .strict()
  .refine(isGradingChanges);

const detailNumber = (key: DetailKey) => {
  const [min, max] = detailLimits[key];
  return z.number().finite().min(min).max(max).optional();
};
export const detailsSchema = z
  .object({
    enabled: z.boolean().optional(),
    sharpeningEnabled: z.boolean().optional(),
    noiseEnabled: z.boolean().optional(),
    sharpening: detailNumber("sharpening"),
    radius: detailNumber("radius"),
    detail: detailNumber("detail"),
    masking: detailNumber("masking"),
    luminanceNoise: detailNumber("luminanceNoise"),
    luminanceDetail: detailNumber("luminanceDetail"),
    luminanceContrast: detailNumber("luminanceContrast"),
    colorNoise: detailNumber("colorNoise"),
    colorDetail: detailNumber("colorDetail"),
    smoothness: detailNumber("smoothness"),
  })
  .strict()
  .refine(isDetailChanges);

const opticsNumber = (key: OpticsKey) => {
  const [min, max] = opticsLimits[key];
  return z.number().finite().min(min).max(max).optional();
};
const lensProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    make: z.string().trim().min(1).max(160),
    model: z.string().trim().min(1).max(160),
    distortion: z.array(z.number().finite().min(-0.5).max(0.5)).length(3),
    vignette: z.array(z.number().finite().min(-2).max(2)).length(3),
    aberration: z.array(z.number().finite().min(-0.01).max(0.01)).length(2),
  })
  .strict();
export const opticsSchema = z
  .object({
    enabled: z.boolean().optional(),
    removeAberration: z.boolean().optional(),
    profileEnabled: z.boolean().optional(),
    constrainCrop: z.boolean().optional(),
    profile: lensProfileSchema.optional(),
    distortionAmount: opticsNumber("distortionAmount"),
    vignetteAmount: opticsNumber("vignetteAmount"),
    distortion: opticsNumber("distortion"),
    vignette: opticsNumber("vignette"),
    midpoint: opticsNumber("midpoint"),
    red: opticsNumber("red"),
    blue: opticsNumber("blue"),
    purpleAmount: opticsNumber("purpleAmount"),
    purpleHue: opticsNumber("purpleHue"),
    purpleRange: opticsNumber("purpleRange"),
    greenAmount: opticsNumber("greenAmount"),
    greenHue: opticsNumber("greenHue"),
    greenRange: opticsNumber("greenRange"),
  })
  .strict()
  .refine(isOpticsChanges);

const blurLevel = z.number().finite().min(0).max(100).optional();
const blurAngle = z.number().finite().min(-180).max(180).optional();
const depthPointSchema = z
  .object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) })
  .strict();
const depthStrokeSchema = z
  .object({
    mode: z.enum(["focus", "blur"]),
    size: z.number().finite().min(1).max(100),
    feather: z.number().finite().min(0).max(100),
    points: z.array(depthPointSchema).min(1).max(256),
  })
  .strict();
const depthMapSchema = z
  .object({
    width: z.number().int().min(1).max(256),
    height: z.number().int().min(1).max(256),
    values: z.array(z.number().finite().min(0).max(1)).min(1).max(65536),
  })
  .strict();
export const lensBlurSchema = z
  .object({
    enabled: z.boolean().optional(),
    amount: blurLevel,
    source: z.enum(["radial", "linear", "map"]).optional(),
    centerX: blurLevel,
    centerY: blurLevel,
    angle: blurAngle,
    focusNear: blurLevel,
    focusFar: blurLevel,
    transition: blurLevel,
    shape: z.enum(bokehShapes).optional(),
    rotation: blurAngle,
    boost: blurLevel,
    threshold: blurLevel,
    catEye: blurLevel,
    invert: z.boolean().optional(),
    depthMap: depthMapSchema.optional(),
    strokes: z.array(depthStrokeSchema).max(64).optional(),
  })
  .strict()
  .refine(isLensBlurChanges);

export const calibrationSchema = z
  .object({
    enabled: z.boolean().optional(),
    shadowTint: level,
    redHue: level,
    redSaturation: level,
    greenHue: level,
    greenSaturation: level,
    blueHue: level,
    blueSaturation: level,
  })
  .strict()
  .refine(isCalibrationChanges);
