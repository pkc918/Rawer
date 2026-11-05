import { describe, expect, it } from "vite-plus/test";
import {
  calculateHistogram,
  histogramPaths,
  histogramRegions,
  histogramDragValue,
  clippingMask,
  samplePixel,
} from "./histogram";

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

  it("clamps drags and preserves exposure precision and tone steps", () => {
    expect(histogramDragValue(histogramRegions[2], 0.2, 0.125)).toBe(1.45);
    expect(histogramDragValue(histogramRegions[0], 0, 0.123)).toBe(25);
    expect(histogramDragValue(histogramRegions[2], 4, 2)).toBe(5);
    expect(histogramDragValue(histogramRegions[4], -80, -1)).toBe(-100);
  });

  it("marks black pixels blue and any saturated channel red without flagging transparent pixels", () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255, 255, 100, 50, 255, 0, 128, 0, 255, 255, 255, 255, 0,
    ]);
    expect([...clippingMask(pixels, { shadows: true, highlights: true })]).toEqual([
      0, 0, 255, 220, 255, 0, 0, 220, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(
      [...clippingMask(pixels, { shadows: false, highlights: false })].every((v) => v === 0),
    ).toBe(true);
    expect([...clippingMask(pixels, { shadows: false, highlights: true })].slice(0, 4)).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it("samples normalized image coordinates and ignores outside or transparent pixels", () => {
    const pixels = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 0, 0, 0, 0]),
    } as ImageData;
    expect(samplePixel(pixels, { x: 0.99, y: 0.1 })).toEqual([40, 50, 60]);
    expect(samplePixel(pixels, { x: 0.1, y: 0.99 })).toEqual([70, 80, 90]);
    expect(samplePixel(pixels, { x: 0.99, y: 0.99 })).toBeUndefined();
    expect(samplePixel(pixels, { x: 1, y: 0 })).toBeUndefined();
    expect(samplePixel(pixels, { x: -0.1, y: 0 })).toBeUndefined();
  });
});
