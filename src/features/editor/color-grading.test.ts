import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapGrading,
  createGrader,
  gradingRanges,
  gradingWeights,
  hasActiveGrading,
  resolveGrading,
} from "./color-grading";
import { applyAdjustmentCommand, changeGradingAdjustments } from "./adjustment-commands";
import { engineAdjustments, hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";

const base = { exposure: 0, contrast: 0, saturation: 0 };
const luma = (c: number[]) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
describe("color grading", () => {
  it("keeps legacy/default/disabled/zero-strength output unchanged", () => {
    const pixels = new Uint8ClampedArray([12, 30, 87, 255, 127, 127, 127, 123, 1, 2, 3, 0]);
    const expected = pixels.slice();
    const grading = resolveGrading();
    expect(hasActiveGrading(grading)).toBe(false);
    applyBitmapGrading(pixels, grading);
    expect(pixels).toEqual(expected);
    grading.global = { hue: 230, saturation: 80, luminance: 20 };
    for (const changes of [{ enabled: false }, { amount: 0 }]) {
      applyBitmapGrading(pixels, { ...grading, ...changes });
      expect(pixels).toEqual(expected);
    }
    expect(sameAdjustments(base, { ...base, grading: resolveGrading() })).toBe(true);
  });
  it("separates tonal ranges, blends smoothly, and shifts balance toward highlights", () => {
    for (const blending of [0, 50, 100])
      for (const balance of [-100, 0, 100]) {
        for (let y = 0; y <= 1; y += 0.01) {
          const weights = gradingWeights(y, blending, balance);
          expect(weights.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
          expect(weights.every((w) => w >= 0 && w <= 1)).toBe(true);
        }
      }
    expect(gradingWeights(0.5, 0, 0)[1]).toBeGreaterThan(gradingWeights(0.5, 100, 0)[1]);
    expect(gradingWeights(0.5, 50, 100)[2]).toBeGreaterThan(gradingWeights(0.5, 50, -100)[2]);
    const p = resolveGrading();
    p.shadows = { hue: 230, saturation: 80, luminance: 0 };
    p.highlights = { hue: 35, saturation: 80, luminance: 0 };
    const grade = createGrader(p);
    expect(grade([0.15, 0.15, 0.15])[2]).toBeGreaterThan(grade([0.15, 0.15, 0.15])[0]);
    expect(grade([0.85, 0.85, 0.85])[0]).toBeGreaterThan(grade([0.85, 0.85, 0.85])[2]);
  });
  it("preserves luminance while tinting and protects black/white endpoints", () => {
    const p = resolveGrading();
    p.global = { hue: 220, saturation: 100, luminance: 0 };
    const grade = createGrader(p);
    expect(grade([0, 0, 0])).toEqual([0, 0, 0]);
    expect(grade([1, 1, 1])).toEqual([1, 1, 1]);
    for (const c of [
      [0.2, 0.4, 0.7],
      [0.8, 0.1, 0.2],
      [0.5, 0.5, 0.5],
    ]) {
      expect(luma(grade(c))).toBeCloseTo(luma(c), 10);
    }
    const pixels = new Uint8ClampedArray([127, 127, 127, 73, 127, 127, 127, 0]);
    applyBitmapGrading(pixels, p);
    expect(pixels[3]).toBe(73);
    expect(pixels.slice(4)).toEqual(new Uint8ClampedArray([127, 127, 127, 0]));
  });
  it("supports luminance without saturation and remains finite at simultaneous extremes", () => {
    const p = resolveGrading();
    p.global.luminance = 100;
    expect(createGrader(p)([0, 0, 0])).toEqual([0.5, 0.5, 0.5]);
    p.global.luminance = -100;
    expect(createGrader(p)([1, 1, 1])).toEqual([0.5, 0.5, 0.5]);
    for (const luminance of [-100, 100])
      for (const blending of [0, 100])
        for (const balance of [-100, 100]) {
          p.blending = blending;
          p.balance = balance;
          for (const { key } of gradingRanges) p[key] = { hue: 359, saturation: 100, luminance };
          const grade = createGrader(p);
          for (let r = 0; r <= 10; r++)
            for (let g = 0; g <= 10; g++)
              for (let b = 0; b <= 10; b++)
                expect(
                  grade([r / 10, g / 10, b / 10]).every(
                    (v) => Number.isFinite(v) && v >= 0 && v <= 1,
                  ),
                ).toBe(true);
        }
  });
  it("shares immutable commands, history, reset, and serialized settings", () => {
    const current = { ...base, exposure: 1.25 };
    const next = applyAdjustmentCommand(current, {
      module: "grading",
      changes: { shadows: { hue: 230, saturation: 45 }, balance: -20 },
    });
    expect(current).not.toHaveProperty("grading");
    expect(next.exposure).toBe(1.25);
    expect(hasAdjustments(next)).toBe(true);
    expect(engineAdjustments(JSON.parse(JSON.stringify(next)))).toEqual(next);
    const disabled = changeGradingAdjustments(next, { enabled: false });
    expect(disabled.grading?.shadows.saturation).toBe(45);
    expect(sameAdjustments(next, disabled)).toBe(false);
    const history = photoEditHistoryReducer(createPhotoEditHistory(current), {
      type: "adjust",
      adjustments: next,
    });
    const undo = photoEditHistoryReducer(history, { type: "undo" });
    expect(undo.present).toEqual(current);
    expect(photoEditHistoryReducer(undo, { type: "redo" }).present).toEqual(next);
    expect(hasAdjustments(photoEditHistoryReducer(history, { type: "reset" }).present)).toBe(false);
    expect(hasAdjustments(changeGradingAdjustments(base, { shadows: { hue: 230 } }))).toBe(true);
  });
  it("rejects malformed and out-of-range manual/agent commands", () => {
    for (const changes of [
      null,
      [],
      { extra: 1 },
      { amount: NaN },
      { amount: -1 },
      { blending: 101 },
      { balance: -101 },
      { enabled: 1 },
      { shadows: [] },
      { shadows: null },
      { shadows: { hue: 360 } },
      { shadows: { hue: -1 } },
      { global: { saturation: -1 } },
      { midtones: { hue: "40" } },
      { highlights: { luminance: undefined } },
      { global: { extra: 1 } },
    ]) {
      expect(() => changeGradingAdjustments(base, changes as never)).toThrow();
    }
  });
});
