export type Histogram = {
  red: number[];
  green: number[];
  blue: number[];
  luminance: number[];
};

export type ClippingWarnings = { shadows: boolean; highlights: boolean };
export type PhotoSample = { x: number; y: number };

export const histogramRegions = [
  { key: "blacks", label: "黑色", min: -100, max: 100, step: 1 },
  { key: "shadows", label: "阴影", min: -100, max: 100, step: 1 },
  { key: "exposure", label: "曝光", min: -5, max: 5, step: 0.01 },
  { key: "highlights", label: "高光", min: -100, max: 100, step: 1 },
  { key: "whites", label: "白色", min: -100, max: 100, step: 1 },
] as const;

export function histogramDragValue(
  region: (typeof histogramRegions)[number],
  start: number,
  delta: number,
) {
  const value = start + delta * (region.max - region.min);
  return Number(
    (
      Math.round(Math.max(region.min, Math.min(region.max, value)) / region.step) * region.step
    ).toFixed(2),
  );
}

// Warnings describe the displayed preview: all channels black, or any channel saturated.
export function pixelClipping(red: number, green: number, blue: number): ClippingWarnings {
  return {
    shadows: Math.max(red, green, blue) === 0,
    highlights: Math.max(red, green, blue) === 255,
  };
}

export function clippingMask(pixels: Uint8ClampedArray, warnings: ClippingWarnings) {
  const mask = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const clipped = pixelClipping(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (warnings.highlights && clipped.highlights) {
      mask[i] = 255;
      mask[i + 3] = 220;
    } else if (warnings.shadows && clipped.shadows) {
      mask[i + 2] = 255;
      mask[i + 3] = 220;
    }
  }
  return mask;
}

export function samplePixel(pixels: ImageData, point?: PhotoSample) {
  if (!point || point.x < 0 || point.x >= 1 || point.y < 0 || point.y >= 1) return;
  const i =
    (Math.floor(point.y * pixels.height) * pixels.width + Math.floor(point.x * pixels.width)) * 4;
  if (!pixels.data[i + 3]) return;
  return [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]] as const;
}

// Alpha weights keep transparent pixels from creating a false peak in the shadows.
export function calculateHistogram(pixels: Uint8ClampedArray): Histogram {
  const histogram: Histogram = {
    red: Array(256).fill(0),
    green: Array(256).fill(0),
    blue: Array(256).fill(0),
    luminance: Array(256).fill(0),
  };

  for (let index = 0; index < pixels.length; index += 4) {
    const weight = pixels[index + 3] / 255;
    if (!weight) continue;
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    histogram.red[red] += weight;
    histogram.green[green] += weight;
    histogram.blue[blue] += weight;
    histogram.luminance[Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue)] += weight;
  }

  return histogram;
}

export function histogramPaths(histogram: Histogram): Record<keyof Histogram, string> {
  // Use one scale for every channel so their relative populations remain comparable.
  const peak = Math.max(1, ...Object.values(histogram).flat());
  const path = (bins: number[]) =>
    `M0,100 ${bins.map((count, index) => `L${index},${(100 - (count / peak) * 94).toFixed(2)}`).join(" ")} L255,100 Z`;

  return {
    red: path(histogram.red),
    green: path(histogram.green),
    blue: path(histogram.blue),
    luminance: path(histogram.luminance),
  };
}
