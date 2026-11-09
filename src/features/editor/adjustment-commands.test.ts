import { describe, expect, it } from "vite-plus/test";
import {
  applyAdjustmentCommand,
  changeLightAdjustments,
  changeColorAdjustments,
  changeEffectsAdjustments,
} from "./adjustment-commands";
import { adjustmentDefaults, hasAdjustments, sameAdjustments } from "./adjustments";

describe("module adjustment commands shared by UI and Agent", () => {
  const saved = { exposure: 1, contrast: 15, saturation: 8, grain: 20, grainSize: 40 };
  it("changes only the requested module without mutating a saved photo", () => {
    const light = changeLightAdjustments(saved, { shadows: 30 });
    const color = changeColorAdjustments(light, { tint: -20 });
    const effects = changeEffectsAdjustments(color, { texture: 45, grain: 70 });
    expect(effects).toMatchObject({ ...saved, shadows: 30, tint: -20, texture: 45, grain: 70 });
    expect(saved).not.toHaveProperty("texture");
    expect(light).not.toBe(saved);
    expect(
      applyAdjustmentCommand(saved, { module: "effects", changes: { texture: 45, grain: 70 } }),
    ).toEqual(changeEffectsAdjustments(saved, { texture: 45, grain: 70 }));
  });
  it("uses independent defaults and retains grain settings when amount is zero", () => {
    expect(changeEffectsAdjustments(undefined, { grain: 0 })).toEqual({
      ...adjustmentDefaults,
      engineVersion: 1,
    });
    expect(changeEffectsAdjustments(saved, { grain: 0 })).toMatchObject({
      grain: 0,
      grainSize: 40,
    });
    const legacy = { exposure: 0, contrast: 0, saturation: 0 };
    expect(sameAdjustments(legacy, { ...legacy, grainSize: 25, grainRoughness: 50 })).toBe(true);
    expect(sameAdjustments(legacy, { ...legacy, grainSize: 40 })).toBe(false);
    expect(hasAdjustments({ ...legacy, ...adjustmentDefaults })).toBe(false);
  });
  it("rejects invalid ranges and cross-module keys from tool JSON", () => {
    for (const changes of [
      { grain: -1 },
      { grainSize: 101 },
      { grainRoughness: NaN },
      { texture: Infinity },
      { clarity: -101 },
      { exposure: 2 },
      { grain: "20" },
    ]) {
      expect(() => changeEffectsAdjustments(saved, changes as never)).toThrow();
    }
    expect(() => changeLightAdjustments(saved, { exposure: 6 })).toThrow();
    expect(() =>
      applyAdjustmentCommand(saved, { module: "unknown", changes: {} } as never),
    ).toThrow();
  });
  it("resolves absolute and relative white balance independently of other color values", () => {
    const kelvin = changeColorAdjustments(
      { ...saved, temperature: 30, tint: 12 },
      { temperatureKelvin: 5000 },
    );
    expect(kelvin).toMatchObject({ temperature: 0, temperatureKelvin: 5000, tint: 12 });
    expect(changeColorAdjustments(kelvin, { temperature: -20 }).temperatureKelvin).toBeUndefined();
    const absolute = changeColorAdjustments(kelvin, { tintAbsolute: 35 });
    expect(absolute).toMatchObject({ tint: 0, tintAbsolute: 35 });
    expect(changeColorAdjustments(absolute, { tint: 10 }).tintAbsolute).toBeUndefined();
    expect(
      changeColorAdjustments(kelvin, { temperature: 0, temperatureKelvin: undefined, tint: 0 }),
    ).toMatchObject({ temperature: 0, temperatureKelvin: undefined, tint: 0, grain: 20 });
  });
});
