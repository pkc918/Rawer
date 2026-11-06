import { describe, expect, it } from "vite-plus/test";
import {
  applyBitmapDetails,
  detailDefaults,
  edgeMask,
  hasActiveDetails,
  processDetailPixels,
  resolveDetails,
} from "./details";
import { applyAdjustmentCommand, changeDetailAdjustments } from "./adjustment-commands";
import { engineAdjustments, hasAdjustments, sameAdjustments } from "./adjustments";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";
const base = { exposure: 0, contrast: 0, saturation: 0 };
const variance = (data: Float32Array) => {
  const mean = data.reduce((s, v) => s + v, 0) / data.length;
  return data.reduce((s, v) => s + (v - mean) ** 2, 0) / data.length;
};
describe("detail processing", () => {
  it("keeps legacy/default/disabled edits exactly neutral", () => {
    const source = new Uint8ClampedArray([12, 34, 56, 123, 90, 110, 130, 0]);
    const copy = source.slice();
    applyBitmapDetails(source, 2, 1);
    expect(source).toEqual(copy);
    const p = {
      ...resolveDetails(),
      sharpening: 150,
      luminanceNoise: 100,
      colorNoise: 100,
      enabled: false,
    };
    applyBitmapDetails(source, 2, 1, p);
    expect(source).toEqual(copy);
    expect(hasActiveDetails(p)).toBe(false);
    expect(sameAdjustments(base, { ...base, details: resolveDetails() })).toBe(true);
    expect(hasAdjustments({ ...base, details: resolveDetails() })).toBe(false);
  });
  it("reduces luminance and chroma noise while preserving strong edges", () => {
    const width = 21,
      height = 21;
    const noisy = Float32Array.from(
      { length: width * height * 3 },
      (_, i) => 0.5 + (Math.floor(i / 3) % 2 ? 0.025 : -0.025),
    );
    const result = processDetailPixels(noisy, width, height, {
      ...resolveDetails(),
      luminanceNoise: 100,
    });
    expect(variance(result)).toBeLessThan(variance(noisy) * 0.75);
    const chroma = Float32Array.from(
      { length: width * height * 3 },
      (_, i) =>
        0.5 + (Math.floor(i / 3) % 2 ? 1 : -1) * (i % 3 === 0 ? 0.035 : i % 3 === 1 ? -0.01 : 0.02),
    );
    expect(
      variance(
        processDetailPixels(chroma, width, height, { ...resolveDetails(), colorNoise: 100 }),
      ),
    ).toBeLessThan(variance(chroma));
    const edge = Float32Array.from({ length: width * height * 3 }, (_, i) =>
      Math.floor(i / 3) % width < 10 ? 0.1 : 0.9,
    );
    const protectedEdge = processDetailPixels(edge, width, height, {
      ...resolveDetails(),
      luminanceNoise: 100,
      colorNoise: 100,
    });
    expect(protectedEdge[10 * width * 3 + 9 * 3]).toBeCloseTo(0.1, 4);
    expect(protectedEdge[10 * width * 3 + 10 * 3]).toBeCloseTo(0.9, 4);
  });
  it("sharpens soft edges, masks flat noise, and keeps flat fields unchanged", () => {
    const w = 17,
      h = 9,
      p = { ...resolveDetails(), sharpening: 100, detail: 0 };
    const source = Float32Array.from({ length: w * h * 3 }, (_, i) => {
      const x = Math.floor(i / 3) % w;
      return x < 7 ? 0.2 : x === 7 ? 0.35 : x === 8 ? 0.65 : 0.8;
    });
    const sharp = processDetailPixels(source, w, h, p);
    expect(sharp[(4 * w + 7) * 3]).toBeLessThan(source[(4 * w + 7) * 3]);
    expect(sharp[(4 * w + 8) * 3]).toBeGreaterThan(source[(4 * w + 8) * 3]);
    const flat = new Float32Array(w * h * 3).fill(0.5);
    expect(processDetailPixels(flat, w, h, { ...p, luminanceNoise: 100, colorNoise: 100 })).toEqual(
      flat,
    );
    expect(edgeMask(0.005, 100)).toBe(0);
    expect(edgeMask(0.3, 100)).toBe(1);
    const mask = processDetailPixels(source, w, h, { ...p, masking: 100 }, 1, true);
    expect(mask[0]).toBe(0);
    expect(mask.some((v) => v > 0)).toBe(true);
  });
  it("preserves alpha, ignores invisible colors, and stays bounded at extremes", () => {
    const pixels = new Uint8ClampedArray([127, 127, 127, 123, 255, 0, 255, 0]);
    const p = { ...resolveDetails(), sharpening: 150, luminanceNoise: 100, colorNoise: 100 };
    applyBitmapDetails(pixels, 2, 1, p);
    expect(pixels[3]).toBe(123);
    expect(pixels.slice(4)).toEqual(new Uint8ClampedArray([255, 0, 255, 0]));
    expect(pixels[0]).toBe(127);
    const data = Float32Array.from({ length: 11 * 11 * 3 }, (_, i) => (i % 7) / 6);
    for (const radius of [0.5, 3])
      expect(
        processDetailPixels(data, 11, 11, { ...p, radius }).every(
          (v) => Number.isFinite(v) && v >= 0 && v <= 1,
        ),
      ).toBe(true);
  });
  it("validates shared immutable commands and persists undo/redo/reset semantics", () => {
    const next = applyAdjustmentCommand(base, {
      module: "details",
      changes: { sharpening: 60, luminanceNoise: 35, colorNoise: 25 },
    });
    expect(base).not.toHaveProperty("details");
    expect(next.details?.sharpening).toBe(60);
    expect(engineAdjustments(JSON.parse(JSON.stringify(next)))).toEqual(next);
    const disabled = changeDetailAdjustments(next, { noiseEnabled: false });
    expect(disabled.details?.colorNoise).toBe(25);
    expect(sameAdjustments(next, disabled)).toBe(false);
    expect(hasAdjustments(next)).toBe(true);
    const history = photoEditHistoryReducer(createPhotoEditHistory(base), {
      type: "adjust",
      adjustments: next,
    });
    const undo = photoEditHistoryReducer(history, { type: "undo" });
    expect(undo.present).toEqual(base);
    expect(photoEditHistoryReducer(undo, { type: "redo" }).present).toEqual(next);
    expect(hasAdjustments(photoEditHistoryReducer(history, { type: "reset" }).present)).toBe(false);
    for (const changes of [
      null,
      [],
      { extra: 1 },
      { sharpening: 151 },
      { radius: 0.4 },
      { colorNoise: -1 },
      { masking: NaN },
      { enabled: 1 },
      { detail: undefined },
      { luminanceNoise: "40" },
    ])
      expect(() => changeDetailAdjustments(base, changes as never)).toThrow();
    expect(detailDefaults.sharpening).toBe(0);
  });
});
