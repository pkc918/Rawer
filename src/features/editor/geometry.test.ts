import { describe, expect, it } from "vite-plus/test";
import {
  changeOrientation,
  defaultGeometry,
  geometryMatrix,
  orientedAspect,
  projectGeometry,
} from "./geometry";
import { defaultCrop, orientCrop } from "./crop";

describe("photo orientation", () => {
  it("rotates the crop and flips in the current viewing direction", () => {
    const base = {
      ...defaultCrop,
      x: 0.1,
      y: 0.2,
      width: 0.4,
      height: 0.5,
      angle: 8,
      aspect: 1.2,
      locked: true,
    };
    const turned = orientCrop(base, "right");
    expect(turned.x).toBeCloseTo(0.3);
    expect(turned.y).toBeCloseTo(0.1);
    expect(turned.aspect).toBeCloseTo(1 / 1.2);
    expect(turned.angle).toBe(8);
    const flipped = orientCrop(turned, "flipX");
    expect(flipped.x).toBeCloseTo(0.2);
    expect(flipped.angle).toBe(-8);

    const orientation = changeOrientation(changeOrientation(undefined, "right"), "flipX");
    const geometry = { ...defaultGeometry, orientation };
    expect(orientedAspect(geometry, 1.5)).toBeCloseTo(2 / 3);
    const matrix = geometryMatrix(geometry, 1.5)!;
    const point = projectGeometry(matrix, { x: 0.1, y: 0.3 });
    expect(point.x).toBeCloseTo(0.3);
    expect(point.y).toBeCloseTo(0.1);
    const next = changeOrientation(orientation, "left");
    expect(next).toEqual({ turns: 0, flipX: false, flipY: true });
  });
});
