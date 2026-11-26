import { z } from "zod";
import {
  colorParameterRanges,
  isColorChanges,
  effectsParameterRanges,
  isEffectsChanges,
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
