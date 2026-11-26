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
