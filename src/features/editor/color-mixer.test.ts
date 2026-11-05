import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapMixer,
  hslToRgb,
  rgbToHsl,
  mixColor,
  mixerColors,
  mixerWeights,
  resolveMixer,
  targetMixer,
  hasActiveMixer,
} from "./color-mixer";
import { changeMixerAdjustments, applyAdjustmentCommand } from "./adjustment-commands";
import { engineAdjustments, hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";

const base = { exposure: 0, contrast: 0, saturation: 0 };
describe("color mixer", () => {
  it("round-trips hue circle and neutrals", () => {
    for (let h = 0; h < 360; h += 3) {
      for (const s of [0, 0.05, 0.5, 1])
        for (const l of [0, 0.1, 0.5, 0.9, 1]) {
          const rgb = hslToRgb(h, s, l);
          const result = hslToRgb(...rgbToHsl(rgb));
          result.forEach((v, i) => expect(v).toBeCloseTo(rgb[i], 8));
          mixColor(rgb, resolveMixer()).forEach((v, i) => expect(v).toBeCloseTo(rgb[i], 8));
        }
    }
  });
  it("smoothly weights neighbors, including the magenta/red seam", () => {
    for (let h = -360; h <= 720; h++) {
      const weights = mixerWeights(h);
      expect(weights.reduce((a, b) => a + b)).toBeCloseTo(1, 10);
      expect(weights.filter((v) => v > 0).length).toBeLessThanOrEqual(2);
    }
    expect(mixerWeights(15).slice(0, 2)).toEqual([0.5, 0.5]);
    expect(mixerWeights(330)[0]).toBe(0.5);
    expect(mixerWeights(359.999)[0]).toBeCloseTo(mixerWeights(0.001)[0], 7);
  });
  it("edits only matching colors and preserves gray, alpha, black and white", () => {
    const mixer = resolveMixer();
    mixer.red.saturation = -100;
    expect(mixColor([0.8, 0.2, 0.2], mixer)).toEqual([0.5, 0.5, 0.5]);
    for (const rgb of [
      [0, 0, 0],
      [1, 1, 1],
      [0.3, 0.3, 0.3],
      [0.2, 0.8, 0.2],
    ])
      mixColor(rgb, mixer).forEach((v, i) => expect(v).toBeCloseTo(rgb[i], 8));
    const pixels = new Uint8ClampedArray([204, 51, 51, 73, 204, 51, 51, 0]);
    applyBitmapMixer(pixels, mixer);
    expect([...pixels]).toEqual([128, 128, 128, 73, 204, 51, 51, 0]);
    mixer.enabled = false;
    const unchanged = pixels.slice();
    applyBitmapMixer(pixels, mixer);
    expect(pixels).toEqual(unchanged);
    expect(hasActiveMixer(mixer)).toBe(false);
  });
  it("remains bounded for extreme simultaneous settings across the hue circle", () => {
    for (const amount of [-100, 100]) {
      const mixer = resolveMixer();
      for (const { key } of mixerColors)
        mixer[key] = { hue: amount, saturation: amount, luminance: amount };
      for (let h = 0; h < 360; h++)
        for (const l of [0.01, 0.5, 0.99])
          expect(
            mixColor(hslToRgb(h, 0.6, l), mixer).every(
              (v) => Number.isFinite(v) && v >= 0 && v <= 1,
            ),
          ).toBe(true);
    }
  });
  it("applies image-target drags from a stable base and weights adjacent colors", () => {
    const mixer = resolveMixer();
    mixer.orange.saturation = 95;
    const result = targetMixer(mixer, "saturation", mixerWeights(15), 40);
    expect(result.red.saturation).toBe(20);
    expect(result.orange.saturation).toBe(100);
    expect(result.blue.saturation).toBe(0);
    expect(mixer.red.saturation).toBe(0);
  });
  it("validates commands, preserves other modules, and supports persistent undo/redo/reset", () => {
    const current = { ...base, exposure: 1.2, curves: undefined };
    const next = applyAdjustmentCommand(current, {
      module: "mixer",
      changes: { red: { hue: 40 } },
    });
    expect(next.exposure).toBe(1.2);
    expect(current).not.toHaveProperty("mixer");
    expect(next.mixer?.red.hue).toBe(40);
    expect(hasAdjustments(next)).toBe(true);
    expect(sameAdjustments(base, { ...base, mixer: resolveMixer() })).toBe(true);
    const history = photoEditHistoryReducer(createPhotoEditHistory(current), {
      type: "adjust",
      adjustments: next,
    });
    expect(photoEditHistoryReducer(history, { type: "undo" }).present).toEqual(current);
    const redo = photoEditHistoryReducer(photoEditHistoryReducer(history, { type: "undo" }), {
      type: "redo",
    });
    expect(redo.present.mixer?.red.hue).toBe(40);
    expect(hasAdjustments(photoEditHistoryReducer(redo, { type: "reset" }).present)).toBe(false);
    expect(engineAdjustments(JSON.parse(JSON.stringify(next)))).toEqual(next);
    const disabled = changeMixerAdjustments(next, { enabled: false });
    expect(disabled.mixer?.red.hue).toBe(40);
    expect(sameAdjustments(disabled, next)).toBe(false);
    for (const changes of [
      { cyan: {} },
      { red: { hue: NaN } },
      { red: { hue: 101 } },
      { red: { hue: "30" } },
      { red: { hue: undefined } },
      { red: { range: 4 } },
      { enabled: 1 },
      { red: null },
      { red: [] },
    ])
      expect(() => changeMixerAdjustments(base, changes as never)).toThrow();
  });
});
