import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapCalibration,
  calibrationKeys,
  createCalibrator,
  hasActiveCalibration,
  resolveCalibration,
} from "./calibration";
import { applyAdjustmentCommand, changeCalibrationAdjustments } from "./adjustment-commands";
import { engineAdjustments, hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";
const base = { exposure: 0, contrast: 0, saturation: 0 };
const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luma = (c: number[]) =>
  c.map(decode).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);

describe("calibration", () => {
  it("keeps legacy/default/disabled output and alpha unchanged", () => {
    const pixels = new Uint8ClampedArray([12, 30, 87, 255, 120, 80, 40, 73, 1, 2, 3, 0]);
    const expected = pixels.slice();
    for (const p of [
      undefined,
      resolveCalibration(),
      { ...resolveCalibration(), enabled: false, blueHue: -80 },
    ]) {
      expect(hasActiveCalibration(p)).toBe(false);
      applyBitmapCalibration(pixels, p);
      expect(pixels).toEqual(expected);
    }
    applyBitmapCalibration(pixels, { ...resolveCalibration(), blueHue: -80 });
    expect(pixels.slice(0, 3)).not.toEqual(expected.slice(0, 3));
    expect(pixels[3]).toBe(255);
    expect(pixels[7]).toBe(73);
    expect(pixels.slice(8)).toEqual(expected.slice(8));
    expect(sameAdjustments(base, { ...base, calibration: resolveCalibration() })).toBe(true);
  });
  it("changes RGB relationships globally while preserving neutrals and linear luminance", () => {
    for (const key of calibrationKeys.filter((key) => key !== "shadowTint")) {
      for (const v of [-100, 100]) {
        const calibrate = createCalibrator({ ...resolveCalibration(), [key]: v });
        for (const gray of [0, 0.1, 0.5, 1])
          calibrate([gray, gray, gray]).forEach((c) => expect(c).toBeCloseTo(gray, 6));
        for (const c of [
          [0.2, 0.4, 0.7],
          [0.8, 0.1, 0.2],
          [0.9, 0.8, 0.1],
        ]) {
          const result = calibrate(c);
          expect(result.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)).toBe(true);
          expect(luma(result)).toBeCloseTo(luma(c), 6);
          expect(result).not.toEqual(c);
        }
      }
    }
  });
  it("targets shadows with correct green/magenta direction and protects highlights", () => {
    for (const v of [-100, 100]) {
      const calibrate = createCalibrator({ ...resolveCalibration(), shadowTint: v });
      const c = calibrate([0.2, 0.2, 0.2]);
      expect(c[0] > c[1]).toBe(v > 0);
      expect(c[2]).toBeCloseTo(c[0], 6);
      expect(luma(c)).toBeCloseTo(luma([0.2, 0.2, 0.2]), 6);
      calibrate([0.8, 0.8, 0.8]).forEach((n) => expect(n).toBeCloseTo(0.8, 6));
      expect(calibrate([0, 0, 0])).toEqual([0, 0, 0]);
    }
  });
  it("supports immutable module edits, persistence, undo/redo and reset", () => {
    const current = { ...base, exposure: 1.25 };
    const next = applyAdjustmentCommand(current, {
      module: "calibration",
      changes: { blueHue: -65, shadowTint: 20 },
    });
    expect(current).not.toHaveProperty("calibration");
    expect(next.exposure).toBe(1.25);
    expect(hasAdjustments(next)).toBe(true);
    expect(engineAdjustments(JSON.parse(JSON.stringify(next)))).toEqual(next);
    const disabled = changeCalibrationAdjustments(next, { enabled: false });
    expect(disabled.calibration?.blueHue).toBe(-65);
    expect(next.calibration?.enabled).toBe(true);
    expect(sameAdjustments(next, disabled)).toBe(false);
    const history = photoEditHistoryReducer(createPhotoEditHistory(current), {
      type: "adjust",
      adjustments: next,
    });
    const undo = photoEditHistoryReducer(history, { type: "undo" });
    expect(undo.present).toEqual(current);
    expect(photoEditHistoryReducer(undo, { type: "redo" }).present).toEqual(next);
    expect(hasAdjustments(photoEditHistoryReducer(history, { type: "reset" }).present)).toBe(false);
    expect(changeCalibrationAdjustments(next, resolveCalibration()).calibration?.blueHue).toBe(0);
  });
  it("rejects malformed manual and Agent commands", () => {
    for (const changes of [
      null,
      [],
      { extra: 1 },
      { redHue: undefined },
      { enabled: 1 },
      { redHue: "20" },
      { shadowTint: NaN },
      { blueSaturation: Infinity },
      { redHue: -101 },
      { greenSaturation: 101 },
    ])
      expect(() => changeCalibrationAdjustments(base, changes as never)).toThrow();
  });
});
