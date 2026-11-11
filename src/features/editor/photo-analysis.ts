import { calculateHistogram, histogramPaths, pixelClipping } from "./histogram";
export type PhotoAnalysis = {
  pixels: ImageData;
  paths: ReturnType<typeof histogramPaths>;
  clipped: { shadows: boolean; highlights: boolean };
};
export function analyzePixels(pixels: ImageData): PhotoAnalysis {
  const clipped = { shadows: false, highlights: false };
  for (let i = 0; i < pixels.data.length; i += 4) {
    if (!pixels.data[i + 3]) continue;
    const pixel = pixelClipping(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
    clipped.shadows ||= pixel.shadows;
    clipped.highlights ||= pixel.highlights;
  }
  return { pixels, paths: histogramPaths(calculateHistogram(pixels.data)), clipped };
}
