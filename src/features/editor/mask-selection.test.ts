import { describe, expect, it } from "vite-plus/test";
import { defaultMaskAdjustments, validateMasks, type PhotoMask } from "./masks";
import { encodeMaskField, decodeMaskField } from "./mask-field";
import { colorRange, depthRange, luminanceRange } from "./mask-ranges";
import { rasterizeMask } from "./mask-coverage";
import { smartMaskChoices, smartMaskShape, type SceneLabels } from "./smart-masks";

function pixelData(width: number, height: number, data: number[]): ImageData {
  return { width, height, data: new Uint8ClampedArray(data), colorSpace: "srgb" };
}

describe("range masks", () => {
  it("composes sampled color, luma and depth with a persistent geometric intersection", () => {
    const pixels = pixelData(
      2,
      2,
      [240, 96, 16, 255, 30, 80, 210, 255, 240, 96, 16, 255, 16, 16, 16, 255],
    );
    const color = colorRange(pixels, { x: 0.2, y: 0.2 });
    const brightness = luminanceRange(pixels);
    const depth = depthRange({ width: 2, height: 2, values: [0, 0.9, 0.9, 0] });
    expect(decodeMaskField(color.field)[0]).toBe(255);
    expect(decodeMaskField(color.field)[1]).toBeLessThan(96);
    expect(decodeMaskField(brightness.field)[3]).toBe(16);

    const mask: PhotoMask = {
      id: "range",
      name: "范围蒙版",
      enabled: true,
      inverted: false,
      adjustments: { ...defaultMaskAdjustments, exposure: 1 },
      components: [
        { ...color, operation: "add" },
        { ...depth, operation: "intersect" },
      ],
    };
    const reopened = JSON.parse(JSON.stringify(mask)) as PhotoMask;
    expect(() => validateMasks({ items: [reopened] })).not.toThrow();
    const full = rasterizeMask(reopened, { width: 2, height: 2 });
    expect([...full.weights]).toEqual([255, 0, 0, 0]);
    const cropped = rasterizeMask(reopened, {
      width: 2,
      height: 1,
      origin: [0, 1],
      fullSize: [2, 2],
    });
    expect([...cropped.weights]).toEqual([0, 0]);
    expect([
      ...rasterizeMask({ ...reopened, inverted: true }, { width: 2, height: 2 }).weights,
    ]).toEqual([0, 255, 255, 255]);
  });

  it("validates encoded field bounds and lengths at the photo boundary", () => {
    const field = encodeMaskField(2, 1, Uint8Array.of(0, 255));
    expect(decodeMaskField({ ...field })).toEqual(Uint8Array.of(0, 255));
    expect(() => decodeMaskField({ ...field, width: 900 })).toThrow();
    expect(() => decodeMaskField({ ...field, data: "AAAA" })).toThrow();
  });
});

describe("smart mask selections", () => {
  it("selects separate people, click-connected objects, scenery and complementary backgrounds", () => {
    const width = 12,
      height = 8;
    const labels = new Uint8Array(width * height);
    labels.fill(3, 0, width * 2);
    labels.fill(10, width * 2);
    for (let y = 2; y < 6; y++) {
      for (let x = 2; x < 5; x++) labels[y * width + x] = 13;
      for (let x = 8; x < 10; x++) labels[y * width + x] = 13;
    }
    const scene: SceneLabels = { width, height, labels };
    const people = smartMaskChoices(scene, "people");
    expect(people.map(({ label }) => label)).toEqual(["人物 1", "人物 2"]);
    expect(people[0].cells[3 * width + 8]).toBe(0);
    const [object] = smartMaskChoices(scene, "object", { x: 0.75, y: 0.5 });
    expect(object.cells[3 * width + 8]).toBe(255);
    expect(object.cells[3 * width + 2]).toBe(0);
    const [subject] = smartMaskChoices(scene, "subject");
    const [background] = smartMaskChoices(scene, "background");
    for (let i = 0; i < labels.length; i++)
      expect(subject.cells[i] + background.cells[i]).toBe(255);
    expect(smartMaskChoices(scene, "landscape").map(({ label }) => label)).toEqual([
      "天空",
      "植被",
    ]);
    const both = smartMaskShape(scene, "people", people);
    expect(decodeMaskField(both.field)[3 * width + 8]).toBe(255);
  });
});

it("protects thin dark elements inside a bright sky while retaining dark scenes", () => {
  const width = 12,
    height = 8;
  const scene: SceneLabels = { width, height, labels: new Uint8Array(width * height).fill(3) };
  const image = pixelData(
    width,
    height,
    Array.from({ length: width * height }, (_, i) =>
      i % width === 5 ? [28, 22, 12, 255] : [119, 169, 220, 255],
    ).flat(),
  );
  const [sky] = smartMaskChoices(scene, "sky", undefined, image);
  expect(sky.cells[4 * width + 5]).toBe(0);
  expect(sky.cells[4 * width + 6]).toBe(255);
  const dark = pixelData(
    width,
    height,
    Array.from({ length: width * height }, () => [23, 21, 37, 255]).flat(),
  );
  const [night] = smartMaskChoices({ ...scene }, "sky", undefined, dark);
  expect(night.cells.every((value) => value === 255)).toBe(true);
});
