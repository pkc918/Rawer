import { expect, it } from "vite-plus/test";
import { isAgentPhotoAnalysis } from "@rawer/shared";
import { analyzePhotoPixels, type PhotoPixels } from "./photoAnalysis";

function grayPixels(
  width: number,
  height: number,
  value: (x: number, y: number) => number,
): PhotoPixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const channel = value(x, y);
      data.set([channel, channel, channel, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

function solidPixels(
  [red, green, blue]: readonly [number, number, number],
  width = 16,
  height = 16,
): PhotoPixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index++) data.set([red, green, blue, 255], index * 4);
  return { width, height, data };
}

it("summarizes flat frames and ignores fully transparent pixels", () => {
  const black = analyzePhotoPixels(grayPixels(16, 16, () => 0));
  expect(black.histogram.mean).toBe(0);
  expect(black.histogram.luma[0]).toBe(100);
  expect(black.clipping.shadowsPct).toBe(100);
  expect(black.whiteBalance.cast).toBe("unknown");
  expect(isAgentPhotoAnalysis(black)).toBe(true);

  const white = analyzePhotoPixels(grayPixels(16, 16, () => 255));
  expect(white.histogram.mean).toBe(100);
  expect(white.histogram.luma[31]).toBe(100);
  expect(white.clipping.highlightsPct).toBe(100);
  expect(white.whiteBalance.cast).toBe("unknown");

  const neutral = analyzePhotoPixels(grayPixels(16, 16, () => 128));
  expect(neutral.histogram.mean).toBe(50.2);
  expect(neutral.histogram.p50).toBe(50.2);
  expect(neutral.clipping).toEqual({ shadowsPct: 0, highlightsPct: 0 });
  expect(neutral.whiteBalance).toEqual({
    cast: "neutral",
    warmCool: 0,
    greenMagenta: 0,
    samplePct: 100,
  });
  expect(neutral.detail).toEqual({ sharpness: 0, noise: 0 });
  expect(isAgentPhotoAnalysis(neutral)).toBe(true);

  const transparent = analyzePhotoPixels({
    width: 2,
    height: 2,
    data: new Uint8ClampedArray(16),
  });
  expect(transparent.histogram.luma.reduce((sum, bin) => sum + bin, 0)).toBe(0);
  expect(transparent.whiteBalance.cast).toBe("unknown");
  expect(isAgentPhotoAnalysis(transparent)).toBe(true);
});

it("estimates warm, cool and green casts from low-chroma midtone pixels", () => {
  const warm = analyzePhotoPixels(solidPixels([140, 128, 116]));
  expect(warm.whiteBalance.cast).toBe("warm");
  expect(warm.whiteBalance.warmCool).toBeGreaterThan(6);
  expect(warm.whiteBalance.samplePct).toBe(100);

  const cool = analyzePhotoPixels(solidPixels([116, 128, 140]));
  expect(cool.whiteBalance.cast).toBe("cool");
  expect(cool.whiteBalance.warmCool).toBeLessThan(-6);

  const green = analyzePhotoPixels(solidPixels([116, 140, 116]));
  expect(green.whiteBalance.cast).toBe("neutral");
  expect(green.whiteBalance.greenMagenta).toBeGreaterThan(6);

  const saturated = analyzePhotoPixels(solidPixels([220, 100, 40]));
  expect(saturated.whiteBalance.cast).toBe("unknown");
  expect(saturated.whiteBalance.samplePct).toBe(0);
});

it("reports row-major 3x3 region statistics and the rendered frame size", () => {
  const pixels = grayPixels(9, 9, (x, y) => {
    const col = Math.floor(x / 3);
    const row = Math.floor(y / 3);
    return 10 + (row * 3 + col) * 20;
  });
  const analysis = analyzePhotoPixels(pixels, { width: 90, height: 60 });
  expect(analysis.frame).toEqual({ width: 90, height: 60 });
  expect(analysis.regions).toHaveLength(9);
  for (let index = 0; index < 9; index++) {
    const value = 10 + index * 20;
    const region = analysis.regions[index];
    expect(region.row).toBe(Math.floor(index / 3));
    expect(region.col).toBe(index % 3);
    expect(region.meanLuma).toBeCloseTo((value / 255) * 100, 1);
  }
  expect(isAgentPhotoAnalysis(analysis)).toBe(true);
});

it("separates sharp edges from smooth noise in relative detail scores", () => {
  const flat = analyzePhotoPixels(grayPixels(64, 64, () => 128));
  const sharp = analyzePhotoPixels(grayPixels(64, 64, (x) => (x < 32 ? 20 : 235)));
  expect(sharp.detail.sharpness).toBeGreaterThan(flat.detail.sharpness);
  expect(sharp.detail.sharpness).toBeGreaterThan(20);
  expect(sharp.detail.noise).toBeLessThan(5);

  const noisy = analyzePhotoPixels(
    grayPixels(64, 64, (x, y) => 128 + (((x * 37 + y * 17 + x * y * 13) % 41) - 20)),
  );
  expect(noisy.detail.noise).toBeGreaterThan(flat.detail.noise);
  expect(noisy.detail.noise).toBeGreaterThan(20);
  expect(isAgentPhotoAnalysis(noisy)).toBe(true);
});
