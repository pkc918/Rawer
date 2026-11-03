import { describe, expect, it } from "vite-plus/test";
import { fitCanvas, zoomCanvas } from "./canvas-viewport";

describe("infinite canvas viewport", () => {
  it("fits the full image with padding without enlarging small images", () => {
    expect(fitCanvas({ width: 1000, height: 500 }, { width: 564, height: 564 })).toEqual({
      x: 0,
      y: 0,
      scale: 0.5,
    });
    expect(fitCanvas({ width: 200, height: 100 }, { width: 1000, height: 800 }).scale).toBe(1);
  });
  it("keeps the same image point under the zoom anchor after an arbitrary pan", () => {
    const view = { x: 340, y: -190, scale: 0.75 },
      anchor = { x: -72, y: 91 };
    const next = zoomCanvas(view, 2.5, anchor);
    expect((anchor.x - next.x) / next.scale).toBeCloseTo((anchor.x - view.x) / view.scale);
    expect((anchor.y - next.y) / next.scale).toBeCloseTo((anchor.y - view.y) / view.scale);
  });
  it("limits zoom while preserving unbounded canvas movement", () => {
    const view = { x: 100000, y: -100000, scale: 1 };
    expect(zoomCanvas(view, 1, { x: 0, y: 0 })).toEqual(view);
    expect(zoomCanvas(view, 1000, { x: 0, y: 0 }).scale).toBe(32);
    expect(zoomCanvas(view, 0, { x: 0, y: 0 }).scale).toBe(0.001);
  });
  it("keeps a positive finite scale during empty-image and tiny-viewport initialization", () => {
    expect(fitCanvas({ width: 0, height: 0 }, { width: 0, height: 0 }).scale).toBe(1);
    expect(fitCanvas({ width: 8000, height: 6000 }, { width: 1, height: 1 }).scale).toBeGreaterThan(
      0,
    );
  });
});
