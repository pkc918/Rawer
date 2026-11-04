export type Histogram = {
  red: number[];
  green: number[];
  blue: number[];
  luminance: number[];
};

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
