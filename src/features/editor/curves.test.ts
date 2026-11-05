import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapCurves,
  buildCurveLut,
  curveRegions,
  evaluateCurve,
  evaluateParametric,
  hasCurves,
  mapCurveColor,
  resolveCurves,
  sameCurves,
  validateCurves,
} from "./curves";
import {
  changeCurveAdjustments,
  changeLightAdjustments,
  applyAdjustmentCommand,
} from "./adjustment-commands";
import { hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";

describe("professional curve data and interpolation", () => {
  it("keeps neutral curves and legacy photos identical without aliases", () => {
    const first = resolveCurves(),
      second = resolveCurves();
    expect(hasCurves(first)).toBe(false);
    expect(sameCurves(undefined, first)).toBe(true);
    first.rgb[0].y = 20;
    first.parametric.splits[0] = 30;
    expect(second.rgb[0].y).toBe(0);
    expect(second.parametric.splits).toEqual([64, 128, 192]);
    const saved = { exposure: 0, contrast: 0, saturation: 0 };
    expect(sameAdjustments(saved, { ...saved, curves: second })).toBe(true);
    expect(hasAdjustments({ ...saved, curves: second })).toBe(false);
    const pixels = new Uint8ClampedArray([0, 20, 255, 255, 120, 80, 30, 128]);
    const original = pixels.slice();
    applyBitmapCurves(pixels, second);
    expect(pixels).toEqual(original);
  });
  it("interpolates nonuniform points without overshoot, with clip endpoints and reversals", () => {
    const points = [
      { x: 10, y: 20 },
      { x: 11, y: 80 },
      { x: 180, y: 80 },
      { x: 240, y: 0 },
    ];
    expect(evaluateCurve(points, 0)).toBe(20);
    expect(evaluateCurve(points, 255)).toBe(0);
    for (let x = 0; x <= 255; x += 0.25)
      expect(evaluateCurve(points, x)).toBeGreaterThanOrEqual(-1e-5);
    for (let x = 11; x <= 180; x += 0.25) expect(evaluateCurve(points, x)).toBeCloseTo(80, 4);
    for (let x = 10; x <= 240; x += 0.25)
      expect(evaluateCurve(points, x)).toBeLessThanOrEqual(80.00001);
  });
  it("keeps parametric regions monotone, independent and joined at their splits", () => {
    const p = resolveCurves().parametric;
    for (let region = 0; region < 4; region++)
      for (const amount of [-100, 100]) {
        const next = { ...p, [curveRegions[region]]: amount };
        const bounds = [0, ...p.splits, 255];
        const center = (bounds[region] + bounds[region + 1]) / 2;
        expect((evaluateParametric(next, center) - center) * amount).toBeGreaterThan(0);
        for (const x of bounds) expect(evaluateParametric(next, x)).toBeCloseTo(x, 4);
        let before = 0;
        for (let x = 0; x <= 255; x += 0.25) {
          const value = evaluateParametric(next, x);
          expect(value).toBeGreaterThanOrEqual(before - 1e-5);
          before = value;
          if (x < bounds[region] || x > bounds[region + 1]) expect(value).toBeCloseTo(x, 4);
        }
      }
  });
  it("applies composite and channel curves in order and preserves alpha", () => {
    const curves = resolveCurves();
    curves.rgb = [
      { x: 0, y: 20 },
      { x: 255, y: 230 },
    ];
    curves.red = [
      { x: 0, y: 40 },
      { x: 255, y: 255 },
    ];
    const pixels = new Uint8ClampedArray([80, 80, 80, 128, 10, 20, 30, 0]);
    applyBitmapCurves(pixels, curves);
    expect(pixels[0]).toBeGreaterThan(pixels[1]);
    expect(pixels[1]).toBe(pixels[2]);
    expect(pixels[3]).toBe(128);
    expect(pixels.slice(4)).toEqual(new Uint8ClampedArray([10, 20, 30, 0]));
  });
  it("refines composite saturation while retaining the same neutral grayscale response", () => {
    const curves = resolveCurves();
    curves.rgb = [
      { x: 0, y: 0 },
      { x: 128, y: 190 },
      { x: 255, y: 255 },
    ];
    const table = buildCurveLut(curves);
    expect(mapCurveColor([0.15, 0.3, 0.5], table, 0)).not.toEqual(
      mapCurveColor([0.15, 0.3, 0.5], table, 100),
    );
    for (const refine of [0, 50, 100]) {
      const gray = mapCurveColor([0.5, 0.5, 0.5], table, refine);
      expect(gray[0]).toBeCloseTo(gray[1], 6);
      expect(gray[1]).toBeCloseTo(gray[2], 6);
      expect(gray[0]).toBeCloseTo(190 / 255, 2);
    }
  });
});

describe("independent curve commands and history", () => {
  const saved = { exposure: 1, contrast: 20, saturation: 10, grain: 35 };
  it("merges a channel or region without changing other modules or saved references", () => {
    const points = [
      { x: 0, y: 12 },
      { x: 110, y: 150 },
      { x: 255, y: 245 },
    ];
    const first = changeCurveAdjustments(saved, { red: points, parametric: { lights: 45 } });
    points[0].y = 99;
    expect(first).toMatchObject({
      ...saved,
      curves: {
        red: [
          { x: 0, y: 12 },
          { x: 110, y: 150 },
          { x: 255, y: 245 },
        ],
        parametric: { lights: 45 },
      },
    });
    const second = applyAdjustmentCommand(first, {
      module: "curves",
      changes: { parametric: { shadows: -20 } },
    });
    expect(second.curves?.parametric).toMatchObject({ lights: 45, shadows: -20 });
    expect(changeLightAdjustments(second, { exposure: 2 }).curves).toEqual(second.curves);
    expect(saved).not.toHaveProperty("curves");
    let history = photoEditHistoryReducer(createPhotoEditHistory(saved), {
      type: "adjust",
      adjustments: second,
    });
    const reset = changeCurveAdjustments(second, resolveCurves());
    history = photoEditHistoryReducer(history, { type: "adjust", adjustments: reset });
    expect(hasCurves(history.present.curves)).toBe(false);
    expect(photoEditHistoryReducer(history, { type: "undo" }).present).toEqual(second);
    expect(
      photoEditHistoryReducer(photoEditHistoryReducer(history, { type: "undo" }), { type: "redo" })
        .present,
    ).toEqual(reset);
  });
  it("rejects invalid tool payloads and crossing control points", () => {
    for (const changes of [
      { exposure: 1 },
      { rgb: [] },
      {
        rgb: [
          { x: 0, y: 0 },
          { x: 0, y: 255 },
        ],
      },
      {
        rgb: [
          { x: 0, y: NaN },
          { x: 255, y: 255 },
        ],
      },
      { refineSaturation: 101 },
      { parametric: { splits: [64, 64, 192] } },
      { parametric: { shadows: Infinity } },
      { parametric: { unexpected: 1 } },
    ])
      expect(() => changeCurveAdjustments(saved, changes as never)).toThrow();
    const curves = resolveCurves();
    curves.blue = Array.from({ length: 33 }, (_, i) => ({ x: i, y: i }));
    expect(() => validateCurves(curves)).toThrow();
  });
});
