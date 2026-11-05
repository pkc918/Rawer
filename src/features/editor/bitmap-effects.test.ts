import { describe, expect, it } from "vite-plus/test";
import { applyBitmapEffects } from "./bitmap-effects";
import { defaultAdjustments } from "./editor-state";

const width = 101,
  height = 101;
function gray(value = 128) {
  return Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : value,
  );
}
function adjusted(source: Uint8ClampedArray, patch: Record<string, number>) {
  const result = source.slice();
  applyBitmapEffects(result, width, height, { ...defaultAdjustments, ...patch });
  return result;
}
describe("shared display effects", () => {
  it("keeps neutral settings exact, including dormant grain shape controls", () => {
    const source = gray();
    expect(adjusted(source, {})).toEqual(source);
    expect(adjusted(source, { grainSize: 100, grainRoughness: 100 })).toEqual(source);
    expect(adjusted(source, { texture: 100, clarity: -100 })).toEqual(source);
  });
  it.each(["texture", "clarity"])("enhances or softens local detail with %s", (key) => {
    const source = gray(100);
    const center = (50 * width + 50) * 4;
    source.fill(150, center, center + 3);
    expect(adjusted(source, { [key]: 70 })[center]).toBeGreaterThan(150);
    expect(adjusted(source, { [key]: -70 })[center]).toBeLessThan(150);
  });
  it("removes haze or adds haze in opposite directions", () => {
    const source = gray();
    expect(adjusted(source, { dehaze: 70 })[0]).toBeLessThan(128);
    expect(adjusted(source, { dehaze: -70 })[0]).toBeGreaterThan(128);
  });
  it("darkens or lightens the edge while retaining the center", () => {
    const source = gray();
    const center = (50 * width + 50) * 4;
    expect(adjusted(source, { vignette: -100 })[0]).toBeLessThan(128);
    expect(adjusted(source, { vignette: 100 })[0]).toBeGreaterThan(128);
    expect(adjusted(source, { vignette: -100 })[center]).toBe(128);
  });
  it("produces stable monochrome grain whose size and roughness work independently", () => {
    const source = gray();
    const grain = adjusted(source, { grain: 100 });
    expect(grain).not.toEqual(source);
    expect(adjusted(source, { grain: 100 })).toEqual(grain);
    expect(adjusted(source, { grain: 100, grainSize: 90 })).not.toEqual(grain);
    expect(adjusted(source, { grain: 100, grainRoughness: 100 })).not.toEqual(grain);
    for (let i = 0; i < grain.length; i += 4) {
      expect(grain[i]).toBe(grain[i + 1]);
      expect(grain[i]).toBe(grain[i + 2]);
    }
  });
  it("preserves transparent RGB, alpha and all finite output at extreme settings", () => {
    const source = gray();
    source.set([20, 50, 210, 0, 90, 100, 110, 128]);
    const result = adjusted(source, {
      texture: -100,
      clarity: 100,
      dehaze: 100,
      vignette: -100,
      grain: 100,
      grainSize: 100,
      grainRoughness: 100,
    });
    expect(result.slice(0, 4)).toEqual(source.slice(0, 4));
    expect(result[7]).toBe(128);
    expect(result.every(Number.isFinite)).toBe(true);
  });
});
