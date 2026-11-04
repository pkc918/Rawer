import { describe, expect, it } from "vite-plus/test";
import { calculateHistogram, histogramPaths } from "./histogram";

describe("photo histogram", () => {
  it("counts channel values and perceptual luminance independently", () => {
    const histogram = calculateHistogram(
      new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 128, 128, 128, 255]),
    );
    for (const channel of [histogram.red, histogram.green, histogram.blue]) {
      expect(channel[0]).toBe(2);
      expect(channel[128]).toBe(1);
      expect(channel[255]).toBe(1);
      expect(channel.reduce((sum, count) => sum + count, 0)).toBe(4);
    }
    for (const value of [54, 182, 18, 128]) expect(histogram.luminance[value]).toBe(1);
  });

  it("ignores invisible pixels and weights translucent pixels", () => {
    const histogram = calculateHistogram(new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 128]));
    for (const bins of Object.values(histogram)) {
      expect(bins[0]).toBe(0);
      expect(bins[255]).toBeCloseTo(128 / 255);
    }
  });

  it("uses a shared vertical scale and produces finite empty paths", () => {
    const histogram = calculateHistogram(
      new Uint8ClampedArray([100, 0, 0, 255, 100, 255, 255, 255]),
    );
    const paths = histogramPaths(histogram);
    expect(paths.red).toContain("L100,6.00");
    expect(paths.green).toContain("L255,53.00");
    for (const path of Object.values(histogramPaths(calculateHistogram(new Uint8ClampedArray())))) {
      expect(path).not.toMatch(/NaN|Infinity/);
      expect(path).toContain("L255,100.00 L255,100 Z");
    }
  });
});
