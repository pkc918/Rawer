import { describe, expect, it } from "vite-plus/test";
import { adjustmentDefaults, engineAdjustments, resolveAdjustments } from "./adjustments";

describe("per-photo adjustment values", () => {
  it("reads each photo's own settings and fills missing controls from defaults", () => {
    const first = resolveAdjustments({ exposure: 1.3, temperature: 42, shadows: -20 });
    const second = resolveAdjustments({ contrast: -12, highlights: -35 });
    const untouched = resolveAdjustments();
    expect(first).toMatchObject({ exposure: 1.3, temperature: 42, shadows: -20 });
    expect(second).toEqual({
      ...adjustmentDefaults,
      engineVersion: 1,
      contrast: -12,
      highlights: -35,
    });
    expect(untouched).toEqual({ ...adjustmentDefaults, engineVersion: 1 });
  });

  it("returns independent values without mutating a saved photo or shared defaults", () => {
    const saved = { exposure: 0.7, contrast: 15, saturation: 0 };
    const first = resolveAdjustments(saved);
    const second = resolveAdjustments();
    first.exposure = 3;
    first.temperature = -60;
    expect(saved.exposure).toBe(0.7);
    expect(second.exposure).toBe(0);
    expect(second.temperature).toBe(0);
    expect(resolveAdjustments(saved).exposure).toBe(0.7);
    expect(Object.isFrozen(adjustmentDefaults)).toBe(true);
  });

  it("treats undefined optional controls as missing while preserving explicit zero", () => {
    expect(
      engineAdjustments({
        exposure: 0,
        contrast: 0,
        saturation: 0,
        engineVersion: undefined,
        temperature: undefined,
        shadows: undefined,
      }),
    ).toEqual({ ...adjustmentDefaults, engineVersion: 1 });
  });
});
