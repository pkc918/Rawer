import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapOptics,
  defringe,
  estimateAberration,
  hasActiveOptics,
  opticsCoefficients,
  opticsPosition,
  resolveOptics,
  validateLensProfile,
} from "./optics";
import { changeOpticsAdjustments } from "./adjustment-commands";
import { engineAdjustments, hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";
import { findLensProfile, mergeLensProfiles, parseLensProfiles } from "./lens-profiles";
const base = { exposure: 0, contrast: 0, saturation: 0 };
const profile = {
  name: "Calibrated lens",
  make: "Example",
  model: "24mm",
  distortion: [-0.1, 0.01, 0] as [number, number, number],
  vignette: [1, 0.2, 0] as [number, number, number],
  aberration: [0.001, -0.001] as [number, number],
};
function gray(w = 31, h = 21, level = 90) {
  return Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : level));
}
describe("optics editing and rendering", () => {
  it("keeps legacy, neutral and disabled edits pixel exact", () => {
    const original = new Uint8ClampedArray([12, 34, 56, 73, 255, 0, 90, 0]);
    for (const settings of [
      undefined,
      resolveOptics(),
      resolveOptics({ enabled: false, distortion: 100, vignette: 100, removeAberration: true }),
    ]) {
      const copy = original.slice();
      applyBitmapOptics(copy, 2, 1, settings);
      expect(copy).toEqual(original);
    }
    expect(sameAdjustments(base, { ...base, optics: resolveOptics() })).toBe(true);
    expect(hasAdjustments({ ...base, optics: resolveOptics() })).toBe(false);
  });
  it("persists per-photo values and preserves disabled settings through history", () => {
    const next = changeOpticsAdjustments(
      { ...base, exposure: 1, vignette: -40 },
      { distortion: 35, vignette: 60, purpleAmount: 40, profile, profileEnabled: true },
    );
    expect(next.vignette).toBe(-40);
    expect(base).not.toHaveProperty("optics");
    const disabled = changeOpticsAdjustments(next, { enabled: false });
    expect(disabled.optics?.distortion).toBe(35);
    expect(hasActiveOptics(disabled.optics)).toBe(false);
    expect(engineAdjustments(JSON.parse(JSON.stringify(disabled)))).toEqual(disabled);
    const h = photoEditHistoryReducer(createPhotoEditHistory(base), {
      type: "adjust",
      adjustments: next,
    });
    const undo = photoEditHistoryReducer(h, { type: "undo" });
    expect(undo.present).toEqual(base);
    expect(photoEditHistoryReducer(undo, { type: "redo" }).present).toEqual(next);
    expect(photoEditHistoryReducer(h, { type: "reset" }).present).toEqual(base);
  });
  it("corrects vignetting in linear light and leaves the center unchanged", () => {
    const positive = gray(),
      negative = gray();
    applyBitmapOptics(positive, 31, 21, resolveOptics({ vignette: 100 }));
    applyBitmapOptics(negative, 31, 21, resolveOptics({ vignette: -100 }));
    expect(positive[0]).toBeGreaterThan(150);
    expect(negative[0]).toBeLessThan(60);
    const center = (10 * 31 + 15) * 4;
    expect(positive[center]).toBe(90);
    expect(negative[center]).toBe(90);
  });
  it("uses profile strength 100 as full calibration and keeps manual adjustments independent", () => {
    const p = resolveOptics({ profile, profileEnabled: true });
    expect(opticsCoefficients(p).k).toEqual(profile.distortion);
    expect(opticsCoefficients({ ...p, removeAberration: true }, [0.004, -0.005]).ca).toEqual([
      0.004, -0.005,
    ]);
    expect(opticsCoefficients({ ...p, removeAberration: true }, [0, 0]).ca).toEqual(
      profile.aberration,
    );
    expect(opticsCoefficients({ ...p, distortionAmount: 0 }).k.every((v) => v === 0)).toBe(true);
    expect(opticsCoefficients({ ...p, profileEnabled: false, distortion: 10 }).k[0]).toBeCloseTo(
      -0.03,
    );
    expect(opticsCoefficients({ ...p, profileEnabled: false }).ca).toEqual([0, 0]);
  });
  it("constrains positive radial distortion without introducing empty edges", () => {
    for (const p of [
      resolveOptics({ distortion: -100 }),
      resolveOptics({
        profile: { ...profile, distortion: [0.3, 0.2, 0.1] },
        profileEnabled: true,
        distortionAmount: 200,
        red: 100,
      }),
    ]) {
      const c = opticsCoefficients(p);
      for (let y = 0; y < 31; y++)
        for (let x = 0; x < 31; x++)
          for (const channel of [0, 1, 2]) {
            const [sx, sy] = opticsPosition(x, y, 31, 31, c, channel);
            expect(sx).toBeGreaterThanOrEqual(-0.5);
            expect(sx).toBeLessThanOrEqual(30.5);
            expect(sy).toBeGreaterThanOrEqual(-0.5);
            expect(sy).toBeLessThanOrEqual(30.5);
          }
    }
    const unconstrained = gray(31, 31);
    applyBitmapOptics(
      unconstrained,
      31,
      31,
      resolveOptics({ distortion: -100, constrainCrop: false }),
    );
    expect(unconstrained.slice(0, 4)).toEqual(new Uint8ClampedArray([0, 0, 0, 255]));
  });
  it("preserves alpha and prevents hidden transparent colors contaminating resampled edges", () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 0, 0, 128, 0, 255, 0, 128, 0, 255]);
    applyBitmapOptics(pixels, 3, 1, resolveOptics({ distortion: 40 }));
    expect(pixels[4]).toBe(0);
    expect(pixels[5]).toBe(128);
    expect(pixels[6]).toBe(0);
    expect(pixels[3]).toBeLessThan(50);
  });
  it("targets fringe hues at edges while protecting flat colors and neutral pixels", () => {
    const p = resolveOptics({ purpleAmount: 100, purpleHue: 300, greenAmount: 100 });
    expect(defringe([0.8, 0.1, 0.8], 0, p)).toEqual([0.8, 0.1, 0.8]);
    const corrected = defringe([0.8, 0.1, 0.8], 1, p);
    expect(corrected[0]).toBeCloseTo(corrected[1]);
    expect(defringe([1, 0, 0], 1, p)).toEqual([1, 0, 0]);
    expect(defringe([0.5, 0.5, 0.5], 1, p)).toEqual([0.5, 0.5, 0.5]);
  });
  it("estimates lateral channel misregistration and declines featureless images", () => {
    const w = 320,
      h = 240;
    const signal = (x: number, y: number) => 0.5 + 0.35 * Math.sin(x * 0.4) * Math.cos(y * 0.11);
    const pixels = Float32Array.from({ length: w * h * 3 }, (_, i) => {
      const x = Math.floor(i / 3) % w,
        y = Math.floor(Math.floor(i / 3) / w),
        scale = i % 3 === 0 ? 1.003 : i % 3 === 2 ? 0.997 : 1;
      return signal(
        (x + 0.5 - w / 2) / scale + w / 2 - 0.5,
        (y + 0.5 - h / 2) / scale + h / 2 - 0.5,
      );
    });
    const estimate = estimateAberration(pixels, w, h);
    expect(estimate[0]).toBeCloseTo(0.003, 3);
    expect(estimate[1]).toBeCloseTo(-0.003, 3);
    expect(estimateAberration(new Float32Array(w * h * 3).fill(0.4), w, h)).toEqual([0, 0]);
  });
  it("validates imported configurations and matches exact normalized metadata", () => {
    expect(parseLensProfiles(JSON.stringify(profile))).toEqual([profile]);
    expect(findLensProfile([profile], { make: "example", lensModel: " 24mm " })).toEqual(profile);
    expect(findLensProfile([profile], { make: "Other", lensModel: "24mm" })).toBeUndefined();
    expect(mergeLensProfiles([profile], [{ ...profile, distortion: [0.1, 0, 0] }])).toHaveLength(1);
    expect(() => validateLensProfile({ ...profile, aberration: [0.1, 0] })).toThrow();
    expect(() => parseLensProfiles('{"name":"fake"}')).toThrow();
  });
  it("matches full-frame processing when an original-size tile includes the sampling halo", () => {
    const w = 41,
      h = 31,
      tw = 25,
      th = 23,
      ox = 8,
      oy = 4;
    const original = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : 40 + (Math.floor(i / 4) % w) * 3 + (i % 3) * 12,
    );
    const full = original.slice();
    const tile = new Uint8ClampedArray(tw * th * 4);
    for (let y = 0; y < th; y++)
      tile.set(
        original.subarray(((y + oy) * w + ox) * 4, ((y + oy) * w + ox + tw) * 4),
        y * tw * 4,
      );
    const p = resolveOptics({ distortion: 25, vignette: 45, red: 30, purpleAmount: 20 });
    applyBitmapOptics(full, w, h, p);
    applyBitmapOptics(tile, tw, th, p, { origin: [ox, oy], fullSize: [w, h] });
    for (let y = 7; y < 16; y++)
      for (let x = 7; x < 18; x++)
        expect(tile.slice((y * tw + x) * 4, (y * tw + x + 1) * 4)).toEqual(
          full.slice(((y + oy) * w + x + ox) * 4, ((y + oy) * w + x + ox + 1) * 4),
        );
  });
  it("rejects malformed, nonfinite and out-of-range editing commands", () => {
    for (const patch of [
      null,
      [],
      { extra: 1 },
      { constructor: 1 },
      { enabled: 1 },
      { distortion: NaN },
      { vignette: Infinity },
      { distortion: 101 },
      { purpleHue: 179 },
      { greenRange: 0 },
      { profileEnabled: true },
      { profile: null },
    ])
      expect(() => changeOpticsAdjustments(base, patch as never)).toThrow();
  });
});
