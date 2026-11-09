import { applyBitmapCalibration, hasActiveCalibration } from "./calibration";
import { renderLensBlur } from "./lens-blur-renderer";
import { applyBitmapLensBlur, hasActiveLensBlur } from "./lens-blur";
import { applyBitmapOptics, hasActiveOptics } from "./optics";
import { applyBitmapDetails, hasActiveDetails } from "./details";
import type { DetailRenderOptions } from "./raw-preview-renderer";
import { applyBitmapGrading, hasActiveGrading } from "./color-grading";
import type { PhotoAdjustments } from "@/features/projects/types";
import { defaultAdjustments, previewFilter } from "./editor-state";
import { applyBitmapEffects, hasEffects } from "./bitmap-effects";
import { drawBitmapEffects } from "./bitmap-effects-renderer";
import { applyBitmapCurves, hasCurves } from "./curves";
import { applyBitmapMixer, hasActiveMixer } from "./color-mixer";

const tableSize = 1024;
const decodeSrgb = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const encodeSrgb = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
  const v = i / 4096;
  return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
});
const smoothstep = (min: number, max: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
};

/** Relative white balance in linear sRGB, then chroma-weighted color intensity. */
export function applyBitmapColors(pixels: Uint8ClampedArray, values: PhotoAdjustments) {
  const { temperature = 0, tint = 0, vibrance = 0, saturation = 0 } = values;
  if (!temperature && !tint && !vibrance && !saturation) return;
  const balance = Boolean(temperature || tint);
  const gains = [2 ** (temperature / 200), 2 ** (-tint / 200), 2 ** (-temperature / 200)];
  const norm = 0.2126 * gains[0] + 0.7152 * gains[1] + 0.0722 * gains[2];
  const channels = gains.map((gain) =>
    Uint8ClampedArray.from(
      decodeSrgb,
      (v) => encodeSrgb[Math.round(Math.min(1, (v * gain) / norm) * 4096)],
    ),
  );
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const r = balance ? channels[0][pixels[i]] : pixels[i];
    const g = balance ? channels[1][pixels[i + 1]] : pixels[i + 1];
    const b = balance ? channels[2][pixels[i + 2]] : pixels[i + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const high = Math.max(r, g, b);
    const low = Math.min(r, g, b);
    const chroma = high ? (high - low) / high : 0;
    let strength = (1 + saturation / 100) * (1 + (vibrance / 100) * (1 - chroma));
    // Keep the hue and luminance when increased saturation reaches the gamut edge.
    if (high > y) strength = Math.min(strength, (255 - y) / (high - y));
    if (low < y) strength = Math.min(strength, y / (y - low));
    pixels[i] = y + (r - y) * strength;
    pixels[i + 1] = y + (g - y) * strength;
    pixels[i + 2] = y + (b - y) * strength;
  }
}

/** Display-referred tone controls for already rendered JPEG/PNG pixels. */
export function applyBitmapTones(pixels: Uint8ClampedArray, values: PhotoAdjustments) {
  const { highlights = 0, shadows = 0, whites = 0, blacks = 0 } = values;
  if (!highlights && !shadows && !whites && !blacks) return;
  // Build luminance-dependent coefficients once per edit, not per pixel.
  const scales = new Float32Array(tableSize);
  const offsets = new Float32Array(tableSize);
  for (let i = 0; i < tableSize; i++) {
    const y = i / (tableSize - 1);
    const midtones = 4 * y * (1 - y);
    const target = Math.max(
      0,
      Math.min(
        1,
        y +
          (shadows / 100) * 0.35 * midtones * (1 - smoothstep(0.15, 0.65, y)) +
          (highlights / 100) * 0.35 * midtones * smoothstep(0.35, 0.85, y) +
          (blacks / 100) * 0.15 * (1 - smoothstep(0, 0.25, y)) +
          (whites / 100) * 0.15 * smoothstep(0.75, 1, y),
      ),
    );
    // Move towards white or black with the same coefficients for all channels,
    // preserving relative channel differences and avoiding channel-wise curves.
    const scale = target >= y ? (y === 1 ? 1 : (1 - target) / (1 - y)) : target / y;
    scales[i] = scale;
    offsets[i] = target >= y ? (1 - scale) * 255 : 0;
  }
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const luminance = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    const index = Math.round((luminance / 255) * (tableSize - 1));
    for (let channel = 0; channel < 3; channel++)
      pixels[i + channel] = pixels[i + channel] * scales[index] + offsets[index];
  }
}

/** Preview, thumbnails and full-resolution export share the same operation order. */
export function drawBitmapAdjustments(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  values: PhotoAdjustments = defaultAdjustments,
  options: { gpuEffects?: boolean; detail?: DetailRenderOptions } = {},
) {
  const { width, height } = context.canvas;
  let corrected: HTMLCanvasElement | undefined;
  let aberration: [number, number] | undefined;
  if (hasActiveOptics(values.optics)) {
    context.filter = "none";
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    const opticalFrame =
      options.gpuEffects &&
      drawBitmapEffects(
        context,
        pixels.data,
        { ...defaultAdjustments, optics: values.optics },
        { ...options.detail, mask: false },
      );
    if (opticalFrame) aberration = opticalFrame.aberration;
    else {
      aberration = applyBitmapOptics(pixels.data, width, height, values.optics, options.detail);
      context.putImageData(pixels, 0, 0);
    }
    corrected = document.createElement("canvas");
    corrected.width = width;
    corrected.height = height;
    corrected.getContext("2d")!.drawImage(context.canvas, 0, 0);
  }
  context.clearRect(0, 0, width, height);
  // Saturation follows white balance so -100 always produces neutral grayscale.
  context.filter = previewFilter({ ...values, saturation: 0 });
  context.drawImage(corrected ?? image, 0, 0, width, height);
  if (
    !values.highlights &&
    !values.shadows &&
    !values.whites &&
    !values.blacks &&
    !values.temperature &&
    !values.tint &&
    !values.vibrance &&
    !values.saturation &&
    !hasEffects(values) &&
    !hasCurves(values.curves) &&
    !hasActiveMixer(values.mixer) &&
    !hasActiveGrading(values.grading) &&
    !hasActiveCalibration(values.calibration) &&
    !hasActiveDetails(values.details) &&
    !hasActiveLensBlur(values.lensBlur) &&
    !options.detail?.mask
  )
    return aberration;
  const pixels = context.getImageData(0, 0, width, height);
  applyBitmapTones(pixels.data, values);
  applyBitmapColors(pixels.data, values);
  context.putImageData(pixels, 0, 0);
  if (
    !hasEffects(values) &&
    !hasCurves(values.curves) &&
    !hasActiveMixer(values.mixer) &&
    !hasActiveGrading(values.grading) &&
    !hasActiveCalibration(values.calibration) &&
    !hasActiveDetails(values.details) &&
    !hasActiveLensBlur(values.lensBlur) &&
    !options.detail?.mask
  )
    return aberration;
  if (
    options.gpuEffects &&
    drawBitmapEffects(context, pixels.data, { ...values, optics: undefined }, options.detail)
  ) {
    if (hasActiveLensBlur(values.lensBlur) && !options.detail?.mask) {
      try {
        const blurred = renderLensBlur(context.canvas, values.lensBlur!, options.detail);
        context.clearRect(0, 0, width, height);
        context.drawImage(blurred, 0, 0);
      } catch {
        const blurred = context.getImageData(0, 0, width, height);
        applyBitmapLensBlur(blurred.data, width, height, values.lensBlur, options.detail);
        context.putImageData(blurred, 0, 0);
      }
    }
    return aberration;
  }
  applyBitmapCalibration(pixels.data, values.calibration);
  applyBitmapMixer(pixels.data, values.mixer);
  applyBitmapCurves(pixels.data, values.curves);
  applyBitmapGrading(pixels.data, values.grading);
  applyBitmapDetails(
    pixels.data,
    width,
    height,
    values.details,
    options.detail?.scale,
    options.detail?.mask,
  );
  if (!options.detail?.mask) applyBitmapEffects(pixels.data, width, height, values, options.detail);
  if (!options.detail?.mask)
    applyBitmapLensBlur(pixels.data, width, height, values.lensBlur, options.detail);
  context.putImageData(pixels, 0, 0);
  return aberration;
}
