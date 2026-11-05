import { describe, expect, it } from "vite-plus/test";
import { applyBitmapColors, applyBitmapTones } from "./bitmap-adjustments";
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

describe("ordinary image color adjustments", () => {
  const adjust = (rgb: number[], patch: Record<string, number>) => {
    const pixels = new Uint8ClampedArray([...rgb, 255]);
    applyBitmapColors(pixels, { ...defaultAdjustments, ...patch });
    return pixels;
  };

  it("keeps neutral color settings pixel-exact", () => {
    expect(adjust([25, 100, 210], {})).toEqual(new Uint8ClampedArray([25, 100, 210, 255]));
  });

  it("warms and cools relative white balance in opposite directions", () => {
    const warm = adjust([128, 128, 128], { temperature: 70 });
    const cool = adjust([128, 128, 128], { temperature: -70 });
    expect(warm[0]).toBeGreaterThan(warm[2]);
    expect(cool[0]).toBeLessThan(cool[2]);
  });

  it("moves tint between green and magenta", () => {
    const magenta = adjust([128, 128, 128], { tint: 60 });
    const green = adjust([128, 128, 128], { tint: -60 });
    expect(magenta[1]).toBeLessThan(magenta[0]);
    expect(magenta[1]).toBeLessThan(magenta[2]);
    expect(green[1]).toBeGreaterThan(green[0]);
    expect(green[1]).toBeGreaterThan(green[2]);
  });

  it("reduces saturation to neutral gray even with custom white balance", () => {
    const gray = adjust([60, 120, 180], { temperature: 80, tint: -40, saturation: -100 });
    expect(gray[0]).toBe(gray[1]);
    expect(gray[1]).toBe(gray[2]);
  });

  it("increases muted colors more than already saturated colors", () => {
    const muted = adjust([100, 120, 140], { vibrance: 100 });
    expect(muted[2] - muted[0]).toBeGreaterThan(40);
    expect(adjust([255, 0, 0], { vibrance: 100 })).toEqual(new Uint8ClampedArray([255, 0, 0, 255]));
    const subdued = adjust([100, 120, 140], { vibrance: -100 });
    expect(subdued[2] - subdued[0]).toBeLessThan(40);
  });

  it("keeps grayscale neutral under saturation and vibrance changes", () => {
    expect(adjust([128, 128, 128], { vibrance: 100, saturation: 100 })).toEqual(
      new Uint8ClampedArray([128, 128, 128, 255]),
    );
  });

  it("preserves transparency and neutral black under extreme color settings", () => {
    const pixels = new Uint8ClampedArray([120, 80, 40, 0, 60, 100, 160, 128, 0, 0, 0, 255]);
    applyBitmapColors(pixels, {
      ...defaultAdjustments,
      temperature: 100,
      tint: -100,
      vibrance: 100,
      saturation: 100,
    });
    expect(pixels.slice(0, 4)).toEqual(new Uint8ClampedArray([120, 80, 40, 0]));
    expect(pixels[7]).toBe(128);
    expect(pixels.slice(8)).toEqual(new Uint8ClampedArray([0, 0, 0, 255]));
  });
});
