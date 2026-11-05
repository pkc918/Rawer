import type { PhotoAdjustments } from "@/features/projects/types";
import { defaultAdjustments, previewFilter } from "./editor-state";

const tableSize = 1024;
const smoothstep = (min: number, max: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
};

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
) {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  context.filter = previewFilter(values);
  context.drawImage(image, 0, 0, width, height);
  if (!values.highlights && !values.shadows && !values.whites && !values.blacks) return;
  const pixels = context.getImageData(0, 0, width, height);
  applyBitmapTones(pixels.data, values);
  context.putImageData(pixels, 0, 0);
}
