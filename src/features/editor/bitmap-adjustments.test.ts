import { describe, expect, it } from "vite-plus/test";
import { applyBitmapTones } from "./bitmap-adjustments";
import { defaultAdjustments } from "./editor-state";

const adjustGray = (value: number, patch: Record<string, number>) => {
  const pixels = new Uint8ClampedArray([value, value, value, 255]);
  applyBitmapTones(pixels, { ...defaultAdjustments, ...patch });
  expect(pixels[0]).toBe(pixels[1]);
  expect(pixels[1]).toBe(pixels[2]);
  return pixels[0];
};

describe("ordinary image tone adjustments", () => {
  it("leaves neutral settings pixel-exact", () => {
    const pixels = new Uint8ClampedArray([10, 30, 200, 255, 0, 255, 128, 128]);
    const original = pixels.slice();
    applyBitmapTones(pixels, defaultAdjustments);
    expect(pixels).toEqual(original);
  });

  it.each([
    ["shadows", 64],
    ["highlights", 192],
    ["blacks", 24],
    ["whites", 232],
  ] as const)("raises and lowers the %s range", (key, gray) => {
    expect(adjustGray(gray, { [key]: 60 })).toBeGreaterThan(gray);
    expect(adjustGray(gray, { [key]: -60 })).toBeLessThan(gray);
  });

  it("targets shadows and highlights independently", () => {
    expect(adjustGray(224, { shadows: 100 })).toBe(224);
    expect(adjustGray(32, { highlights: -100 })).toBe(32);
    expect(adjustGray(200, { blacks: 100 })).toBe(200);
    expect(adjustGray(50, { whites: -100 })).toBe(50);
  });

  it("lifts the black point and lowers the white point without changing alpha", () => {
    expect(adjustGray(0, { blacks: 100 })).toBeGreaterThan(0);
    expect(adjustGray(255, { whites: -100 })).toBeLessThan(255);
    const pixels = new Uint8ClampedArray([255, 100, 0, 0, 50, 100, 150, 128]);
    applyBitmapTones(pixels, { ...defaultAdjustments, shadows: 100, blacks: 100 });
    expect(pixels.slice(0, 4)).toEqual(new Uint8ClampedArray([255, 100, 0, 0]));
    expect(pixels[7]).toBe(128);
    expect(pixels[4]).toBeLessThan(pixels[5]);
    expect(pixels[5]).toBeLessThan(pixels[6]);
  });
});
