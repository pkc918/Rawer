import { expect, it } from "vite-plus/test";
import {
  exportBaseSize,
  exportSizeFromHeight,
  exportSizeFromPercent,
  exportSizeFromWidth,
  exportSizePercent,
  isValidExportSize,
} from "./export-size";

it("derives the export size from orientation and crop", () => {
  expect(exportBaseSize(6000, 4000)).toEqual({ width: 6000, height: 4000 });
  expect(exportBaseSize(6000, 4000, undefined, 8)).toEqual({ width: 4000, height: 6000 });
  expect(
    exportBaseSize(
      6000,
      4000,
      {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        crop: {
          x: 0,
          y: 1 / 3,
          width: 1,
          height: 2 / 3,
          angle: 0,
          aspect: 1,
          locked: true,
        },
      },
      8,
    ),
  ).toEqual({ width: 4000, height: 4000 });
  expect(
    exportBaseSize(
      6000,
      4000,
      {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        geometry: {
          upright: "off",
          vertical: 0,
          horizontal: 0,
          rotate: 0,
          aspect: 0,
          scale: 100,
          offsetX: 0,
          offsetY: 0,
          orientation: { turns: 1, flipX: false, flipY: false },
        },
      },
      8,
    ),
  ).toEqual({ width: 6000, height: 4000 });
  expect(
    exportBaseSize(6000, 4000, {
      exposure: 0,
      contrast: 0,
      saturation: 0,
      crop: {
        x: 0.25,
        y: 0.25,
        width: 0.5,
        height: 0.5,
        angle: 0,
        aspect: null,
        locked: false,
      },
    }),
  ).toEqual({ width: 3000, height: 2000 });
  expect(
    exportBaseSize(6000, 4000, {
      exposure: 0,
      contrast: 0,
      saturation: 0,
      geometry: {
        upright: "off",
        vertical: 0,
        horizontal: 0,
        rotate: 0,
        aspect: 0,
        scale: 100,
        offsetX: 0,
        offsetY: 0,
        orientation: { turns: 1, flipX: false, flipY: false },
      },
    }),
  ).toEqual({ width: 4000, height: 6000 });
});

it("keeps width, height and scale in sync", () => {
  const base = { width: 6000, height: 4000 };
  expect(exportSizeFromWidth(base, 3000)).toEqual({ width: 3000, height: 2000 });
  expect(exportSizeFromHeight(base, 1000)).toEqual({ width: 1500, height: 1000 });
  expect(exportSizeFromPercent(base, 50)).toEqual({ width: 3000, height: 2000 });
  expect(exportSizePercent(base, { width: 3000, height: 2000 })).toBe(50);
});

it("rejects empty, oversized and non-integer dimensions", () => {
  expect(isValidExportSize({ width: 6000, height: 4000 })).toBe(true);
  expect(isValidExportSize({ width: 0, height: 4000 })).toBe(false);
  expect(isValidExportSize({ width: 10.5, height: 4000 })).toBe(false);
  expect(isValidExportSize({ width: 100_000, height: 100_000 })).toBe(false);
});
