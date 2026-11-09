import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapLensBlur,
  apertureSamples,
  bokehShapes,
  buildDepthGrid,
  defocus,
  focusLensBlur,
  hasActiveLensBlur,
  lensDepth,
  lensBlurSamplingHalo,
  resolveLensBlur,
  refineDepth,
  sampleDepth,
  validateLensBlur,
} from "./lens-blur";
import { changeLensBlurAdjustments, applyAdjustmentCommand } from "./adjustment-commands";
import { engineAdjustments, hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";
import reference from "../../../src-tauri/crates/rawer-engine/tests/fixtures/lens-blur-reference.json";
const base = { exposure: 0, contrast: 0, saturation: 0 };
const pattern = (w: number, h: number) =>
  Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) =>
    i % 4 === 3
      ? 255
      : ((Math.floor(i / 4) % w) * 17 + Math.floor(Math.floor(i / 4) / w) * 31 + (i % 4) * 67) %
        256,
  );

describe("lens blur depth and editing contract", () => {
  it("keeps legacy images neutral and disabled controls dormant", () => {
    expect(sameAdjustments(base, { ...base, lensBlur: resolveLensBlur() })).toBe(true);
    expect(hasAdjustments({ ...base, lensBlur: resolveLensBlur() })).toBe(false);
    for (const p of [
      undefined,
      resolveLensBlur(),
      resolveLensBlur({ enabled: true, amount: 0 }),
      resolveLensBlur({ enabled: false, amount: 100, boost: 100 }),
    ]) {
      const pixels = pattern(31, 21),
        original = pixels.slice();
      applyBitmapLensBlur(pixels, 31, 21, p);
      expect(pixels).toEqual(original);
    }
  });
  it("persists independent photo settings with immutable strokes and atomic undo/redo", () => {
    const stroke = { mode: "focus" as const, size: 20, feather: 50, points: [{ x: 0.5, y: 0.5 }] };
    const next = changeLensBlurAdjustments(
      { ...base, exposure: 1 },
      { enabled: true, strokes: [stroke], shape: "ring" },
    );
    stroke.points[0].x = 0;
    expect(next.lensBlur?.strokes[0].points[0].x).toBe(0.5);
    expect(base).not.toHaveProperty("lensBlur");
    expect(next.exposure).toBe(1);
    const disabled = changeLensBlurAdjustments(next, { enabled: false });
    expect(hasActiveLensBlur(disabled.lensBlur)).toBe(false);
    expect(disabled.lensBlur?.shape).toBe("ring");
    expect(engineAdjustments(JSON.parse(JSON.stringify(disabled)))).toEqual(disabled);
    expect(
      applyAdjustmentCommand(base, { module: "lensBlur", changes: { enabled: true } }).lensBlur
        ?.enabled,
    ).toBe(true);
    const h = photoEditHistoryReducer(createPhotoEditHistory(base), {
      type: "adjust",
      adjustments: next,
    });
    const undo = photoEditHistoryReducer(h, { type: "undo" });
    expect(undo.present).toEqual(base);
    expect(photoEditHistoryReducer(undo, { type: "redo" }).present).toEqual(next);
    expect(photoEditHistoryReducer(h, { type: "reset" }).present).toEqual(base);
  });
  it("uses near/far depth, respects aspect ratio, and reverses imported depth", () => {
    const p = resolveLensBlur();
    expect(lensDepth(p, 0.5, 0.5)).toBe(0);
    expect(lensDepth(p, 0, 0.5)).toBe(1);
    expect(lensDepth(p, 0.6, 0.5, 2)).toBeCloseTo(lensDepth(p, 0.5, 0.7, 2));
    expect(lensDepth({ ...p, source: "linear" }, 0.5, 0)).toBe(1);
    expect(lensDepth({ ...p, source: "linear" }, 0.5, 1)).toBe(0);
    const map = { width: 2, height: 1, values: [0, 1] };
    expect(sampleDepth(map, 0.5, 0.5)).toBe(0.5);
    expect(lensDepth({ ...p, source: "map", depthMap: map, invert: true }, 0.25, 0.5)).toBe(1);
    expect(defocus(0.1, p)).toBe(0);
    expect(defocus(0.21, p)).toBeLessThan(defocus(0.4, p));
  });
  it("samples focus at boundaries without collapsing the focal range", () => {
    const p = resolveLensBlur({ source: "linear", focusNear: 40, focusFar: 60 });
    expect(focusLensBlur(p, { x: 0.5, y: 0 })).toEqual({ focusNear: 80, focusFar: 100 });
    expect(focusLensBlur(p, { x: 0.5, y: 1 })).toEqual({ focusNear: 0, focusFar: 20 });
    expect(focusLensBlur(resolveLensBlur({ invert: true }), { x: 0.3, y: 0.4 })).toMatchObject({
      centerX: 30,
      centerY: 40,
      focusNear: 80,
      focusFar: 100,
    });
  });
  it("paints depth with feathering, preserves untouched areas and applies strokes in order", () => {
    const p = resolveLensBlur({
      source: "map",
      depthMap: { width: 1, height: 1, values: [1] },
      strokes: [{ mode: "focus", size: 50, feather: 100, points: [{ x: 0.5, y: 0.5 }] }],
    });
    const grid = buildDepthGrid(p);
    expect(sampleDepth(grid, 0.5, 0.5)).toBeCloseTo(0.1, 3);
    expect(sampleDepth(grid, 0, 0)).toBe(1);
    expect(sampleDepth(grid, 0.65, 0.5)).toBeGreaterThan(0.1);
    const restored = buildDepthGrid({
      ...p,
      strokes: [...p.strokes, { ...p.strokes[0], mode: "blur" }],
    });
    expect(sampleDepth(restored, 0.5, 0.5)).toBeCloseTo(1, 3);
  });
  it("connects sparse brush events and reserves the full optical sampling halo", () => {
    const p = resolveLensBlur({
      enabled: true,
      amount: 100,
      source: "map",
      depthMap: { width: 1, height: 1, values: [1] },
      strokes: [
        {
          mode: "focus",
          size: 10,
          feather: 50,
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.8, y: 0.5 },
          ],
        },
      ],
    });
    expect(sampleDepth(buildDepthGrid(p), 0.5, 0.5)).toBeCloseTo(0.1, 4);
    expect(lensBlurSamplingHalo(p, 6000, 4000)).toBe(142);
    expect(lensBlurSamplingHalo({ ...p, enabled: false }, 6000, 4000)).toBe(0);
  });
  it("matches a full-frame blur inside a cropped tile with the required halo", () => {
    const w = 97,
      h = 73,
      ox = 15,
      oy = 13,
      tw = 67,
      th = 47;
    const source = pattern(w, h),
      full = source.slice(),
      tile = new Uint8ClampedArray(tw * th * 4);
    for (let y = 0; y < th; y++)
      tile.set(source.subarray(((y + oy) * w + ox) * 4, ((y + oy) * w + ox + tw) * 4), y * tw * 4);
    const p = resolveLensBlur({
      enabled: true,
      amount: 100,
      shape: "anamorphic",
      rotation: 39,
      source: "linear",
    });
    applyBitmapLensBlur(full, w, h, p);
    applyBitmapLensBlur(tile, tw, th, p, { origin: [ox, oy], fullSize: [w, h] });
    for (let y = 8; y < th - 8; y++)
      for (let x = 8; x < tw - 8; x++)
        expect(tile.slice((y * tw + x) * 4, (y * tw + x + 1) * 4)).toEqual(
          full.slice(((y + oy) * w + x + ox) * 4, ((y + oy) * w + x + ox + 1) * 4),
        );
  });
  it("rotates the oval aperture and produces distinct optical kernels", () => {
    const p = resolveLensBlur({ shape: "anamorphic" });
    const a = apertureSamples(p),
      b = apertureSamples({ ...p, rotation: 90 });
    for (let i = 0; i < a.length; i++) {
      expect(b[i].x).toBeCloseTo(-a[i].y);
      expect(b[i].y).toBeCloseTo(a[i].x);
    }
    expect(
      new Set(bokehShapes.map((shape) => JSON.stringify(apertureSamples({ ...p, shape })))),
    ).toHaveLength(5);
  });
  it("rejects malformed, excessive and nonfinite depth data before IPC or persistence", () => {
    for (const patch of [
      null,
      [],
      { unknown: true },
      { enabled: 1 },
      { invert: 1 },
      { amount: NaN },
      { catEye: 101 },
      { focusNear: 90, focusFar: 10 },
      { source: "ai" },
      { source: "map" },
      { depthMap: { width: 999, height: 1, values: [] } },
      { depthMap: { width: 1, height: 1, values: [Infinity] } },
      { strokes: Array(65).fill({}) },
      { strokes: [{ mode: "focus", size: 0, feather: 20, points: [] }] },
      { depthMap: { width: 1, height: 1, values: [0], extra: true } },
      { shape: "fake" },
    ])
      expect(() => changeLensBlurAdjustments(base, patch as never)).toThrow();
    expect(() => validateLensBlur(resolveLensBlur())).not.toThrow();
  });
});

describe("blur brush semantics", () => {
  it("keeps the feather of a blurred foreground out of the focus band", () => {
    const base = resolveLensBlur({
      enabled: true,
      source: "map",
      depthMap: { width: 1, height: 1, values: [0] },
      focusNear: 40,
      focusFar: 60,
      transition: 35,
    });
    const painted = {
      ...base,
      strokes: [{ mode: "blur" as const, size: 60, feather: 100, points: [{ x: 0.5, y: 0.5 }] }],
    };
    const before = buildDepthGrid(base),
      after = buildDepthGrid(painted);
    expect(after.values).toEqual(before.values);
    // This exact point used to land at depth .5 and become fully sharp.
    expect(defocus(sampleDepth(after, 0.65, 0.5), painted)).toBe(1);
  });
  it("never decreases defocus at any feather strength on either side or within focus", () => {
    for (const [focusNear, focusFar] of [
      [0, 20],
      [40, 60],
      [10, 80],
      [70, 90],
      [80, 100],
      [0, 100],
    ]) {
      const p = resolveLensBlur({ focusNear, focusFar });
      for (let d = 0; d <= 100; d++) {
        const depth = d / 100;
        let previous = defocus(depth, p);
        for (let m = 0; m <= 100; m++) {
          const result = refineDepth(depth, m / 100, "blur", focusNear, focusFar);
          const blur = defocus(result, p);
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThanOrEqual(1);
          expect(blur + 1e-12).toBeGreaterThanOrEqual(previous);
          previous = blur;
        }
      }
    }
  });
  it("preserves near/far ordering and chooses an available exit for focused pixels", () => {
    expect(refineDepth(0.1, 0.5, "blur", 40, 60)).toBeCloseTo(0.05);
    expect(refineDepth(0.9, 0.5, "blur", 40, 60)).toBeCloseTo(0.95);
    expect(refineDepth(0.45, 1, "blur", 40, 60)).toBe(0);
    expect(refineDepth(0.55, 1, "blur", 40, 60)).toBe(1);
    expect(refineDepth(0, 1, "blur", 0, 20)).toBe(1);
    expect(refineDepth(1, 1, "blur", 80, 100)).toBe(0);
    expect(refineDepth(0.3, 1, "blur", 0, 100)).toBe(0.3);
  });
  it("does not reduce blur for reversed maps, overlapping strokes or repeated passes", () => {
    for (const invert of [false, true]) {
      const p = resolveLensBlur({
        source: "map",
        depthMap: { width: 2, height: 2, values: [0.05, 0.45, 0.55, 0.95] },
        focusNear: 40,
        focusFar: 60,
        invert,
      });
      let current = buildDepthGrid(p);
      for (let pass = 0; pass < 3; pass++) {
        p.strokes = [
          ...p.strokes,
          {
            mode: "blur",
            size: 70,
            feather: 100,
            points: [
              { x: 0.4, y: 0.4 },
              { x: 0.6, y: 0.6 },
            ],
          },
        ];
        const next = buildDepthGrid(p);
        let minimumChange = 0;
        for (let i = 0; i < next.values.length; i++)
          minimumChange = Math.min(
            minimumChange,
            defocus(next.values[i], p) - defocus(current.values[i], p),
          );
        expect(minimumChange).toBeGreaterThanOrEqual(-1e-7);
        current = next;
      }
    }
  });
  it("preserves the actual blurred image instead of producing a sharp feather ring", () => {
    const w = 97,
      h = 73,
      original = pattern(w, h),
      baseline = original.slice(),
      painted = original.slice();
    const p = resolveLensBlur({
      enabled: true,
      amount: 100,
      source: "map",
      depthMap: { width: 1, height: 1, values: [0] },
      focusNear: 40,
      focusFar: 60,
    });
    applyBitmapLensBlur(baseline, w, h, p);
    applyBitmapLensBlur(painted, w, h, {
      ...p,
      strokes: [{ mode: "blur", size: 60, feather: 100, points: [{ x: 0.5, y: 0.5 }] }],
    });
    expect(baseline).not.toEqual(original);
    expect(painted).toEqual(baseline);
  });
});

describe("lens blur image processing", () => {
  it("retains focused detail and constant-color energy with every aperture", () => {
    const original = pattern(81, 61);
    const pixels = original.slice();
    applyBitmapLensBlur(pixels, 81, 61, resolveLensBlur({ enabled: true, amount: 100 }));
    const center = (30 * 81 + 40) * 4;
    expect(pixels.slice(center, center + 4)).toEqual(original.slice(center, center + 4));
    expect(pixels.slice(0, 4)).not.toEqual(original.slice(0, 4));
    for (const shape of bokehShapes) {
      const flat = Uint8ClampedArray.from({ length: 31 * 31 * 4 }, (_, i) =>
        i % 4 === 3 ? 255 : [90, 120, 150][i % 4],
      );
      const expected = flat.slice();
      applyBitmapLensBlur(flat, 31, 31, resolveLensBlur({ enabled: true, amount: 100, shape }));
      expect(flat).toEqual(expected);
    }
  });
  it("protects sharp foreground colors from spreading into a blurred background", () => {
    const w = 81,
      h = 61;
    const pixels = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : (Math.floor(i / 4) % w < 40 ? [255, 0, 0] : [0, 0, 255])[i % 4],
    );
    const settings = resolveLensBlur({
      enabled: true,
      amount: 100,
      source: "map",
      depthMap: { width: 2, height: 1, values: [0, 1] },
    });
    applyBitmapLensBlur(pixels, w, h, settings);
    expect(pixels[(30 * w + 60) * 4]).toBe(0);
    expect(pixels[(30 * w + 10) * 4]).toBe(255);
  });
  it("preserves alpha and excludes hidden transparent colors", () => {
    const w = 41,
      h = 41;
    const pixels = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) =>
      i % 4 === 3
        ? Math.floor(i / 4) % w < 20
          ? 0
          : 255
        : (Math.floor(i / 4) % w < 20 ? [255, 0, 0] : [0, 100, 0])[i % 4],
    );
    const alpha = pixels.filter((_, i) => i % 4 === 3);
    applyBitmapLensBlur(
      pixels,
      w,
      h,
      resolveLensBlur({
        enabled: true,
        amount: 100,
        source: "map",
        depthMap: { width: 1, height: 1, values: [1] },
      }),
    );
    expect(pixels.filter((_, i) => i % 4 === 3)).toEqual(alpha);
    expect(pixels[(20 * w + 20) * 4]).toBe(0);
    expect(pixels[(20 * w + 20) * 4 + 1]).toBe(100);
  });
  it("matches shared export reference samples for all shapes, maps and refinements", () => {
    for (const entry of reference.cases) {
      const pixels = pattern(reference.width, reference.height);
      applyBitmapLensBlur(
        pixels,
        reference.width,
        reference.height,
        resolveLensBlur(entry.settings as never),
      );
      for (const sample of entry.samples)
        expect(Array.from(pixels.slice(sample.index * 4, sample.index * 4 + 3))).toEqual(
          sample.rgb,
        );
    }
  });
});
