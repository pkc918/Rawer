import { describe, expect, it } from "vite-plus/test";
import { engineAdjustments, hasAdjustments } from "./adjustments";
import {
  rawTemperatureKelvin,
  rawWhiteBalanceMatrix,
  kelvinToSlider,
  sliderToKelvin,
  rawTint,
  whiteBalanceXyz,
} from "./white-balance";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";
import reference from "../../../src-tauri/crates/rawer-engine/tests/fixtures/gpu-reference.json";

const defaults = { exposure: 0, contrast: 0, saturation: 0 };
const calibration = reference.whiteBalance;

describe("manual white balance without inferred initialization", () => {
  it("anchors absolute coordinates at as-shot and changes continuously from that point", () => {
    const input = { ...calibration, asShot: { temperature: 6504, tint: 9.77 } };
    expect([...rawWhiteBalanceMatrix(input, 6504, 9.77)]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const near = rawWhiteBalanceMatrix(input, 6505, 9.77);
    const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    expect(Math.max(...near.map((v, i) => Math.abs(v - identity[i])))).toBeLessThan(0.002);
    expect([...rawWhiteBalanceMatrix(input, 6504, 20)]).not.toEqual(identity);
    const xyz = whiteBalanceXyz(6504, 9.77);
    const sum = xyz.reduce((a, b) => a + b, 0);
    expect(xyz[0] / sum).toBeCloseTo(0.3127, 3);
    expect(xyz[1] / sum).toBeCloseTo(0.329, 3);
  });
  it("displays as-shot calibrated tint while keeping legacy and new edits distinct", () => {
    expect(rawTint(defaults)).toBeUndefined();
    expect(rawTint({ ...defaults, tintAbsolute: 35 })).toBe(35);
    expect(rawTint(defaults)).toBeUndefined();
    expect([...rawWhiteBalanceMatrix(calibration)]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect([...rawWhiteBalanceMatrix(calibration, undefined, 30)]).not.toEqual([
      1, 0, 0, 0, 1, 0, 0, 0, 1,
    ]);
    for (const tintAbsolute of [-150, 0, 150])
      expect(engineAdjustments({ ...defaults, tintAbsolute }).tintAbsolute).toBe(tintAbsolute);
    for (const tintAbsolute of [-151, 151, NaN])
      expect(() => engineAdjustments({ ...defaults, tintAbsolute })).toThrow(/色调/);
    const changed = photoEditHistoryReducer(createPhotoEditHistory(defaults), {
      type: "adjust",
      adjustments: { ...defaults, tintAbsolute: 35 },
    });
    expect(hasAdjustments(changed.present)).toBe(true);
    expect(
      photoEditHistoryReducer(changed, { type: "reset" }).present.tintAbsolute,
    ).toBeUndefined();
  });
  it("uses reciprocal temperature positions while preserving numeric Kelvin values", () => {
    expect(kelvinToSlider(2000)).toBe(0);
    expect(kelvinToSlider(50000)).toBe(1000);
    expect(kelvinToSlider(5000)).toBeCloseTo(625);
    for (const kelvin of [2000, 3200, 5000, 6500, 10000, 50000])
      expect(sliderToKelvin(kelvinToSlider(kelvin))).toBe(kelvin);
  });
  it("leaves unavailable source coordinates empty and preserves explicit edits", () => {
    expect(rawTemperatureKelvin(defaults)).toBeUndefined();
    const legacy = { ...defaults, temperature: 35 };
    expect(rawTemperatureKelvin(legacy)).toBeUndefined();
    expect(legacy.temperature).toBe(35);
    expect(rawTemperatureKelvin(defaults)).toBeUndefined();
    expect(rawTemperatureKelvin({ ...defaults, temperatureKelvin: 5000 })).toBe(5000);
  });

  it("validates the Camera Raw Kelvin range independently of relative temperature", () => {
    for (const temperatureKelvin of [2000, 5000, 50000])
      expect(engineAdjustments({ ...defaults, temperatureKelvin }).temperatureKelvin).toBe(
        temperatureKelvin,
      );
    for (const temperatureKelvin of [1999, 50001, NaN, Infinity])
      expect(() => engineAdjustments({ ...defaults, temperatureKelvin })).toThrow(/色温/);
    expect(() => engineAdjustments({ ...defaults, temperature: 5000 })).toThrow();
  });

  it("keeps as-shot pixels unchanged and computes finite GPU matrices at both ends", () => {
    expect([...rawWhiteBalanceMatrix(calibration)]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    for (const kelvin of [2000, 2850, 5000, 5300, 10000, 50000])
      expect([...rawWhiteBalanceMatrix(calibration, kelvin)].every(Number.isFinite)).toBe(true);
    expect(() => rawWhiteBalanceMatrix(undefined, 5000)).toThrow(/渲染参数/);
    expect(() => rawWhiteBalanceMatrix(calibration, 1000)).toThrow(/色温/);
  });

  it("retains Kelvin through undo, redo and reset without dropping other edits", () => {
    const history = createPhotoEditHistory({ ...defaults, vibrance: 30 });
    const next = photoEditHistoryReducer(history, {
      type: "adjust",
      adjustments: { ...history.present, temperatureKelvin: 5000 },
    });
    expect(hasAdjustments(next.present)).toBe(true);
    expect(
      photoEditHistoryReducer(next, { type: "undo" }).present.temperatureKelvin,
    ).toBeUndefined();
    const redo = photoEditHistoryReducer(photoEditHistoryReducer(next, { type: "undo" }), {
      type: "redo",
    });
    expect(redo.present).toMatchObject({ temperatureKelvin: 5000, vibrance: 30 });
    expect(hasAdjustments(photoEditHistoryReducer(redo, { type: "reset" }).present)).toBe(false);
  });
});
