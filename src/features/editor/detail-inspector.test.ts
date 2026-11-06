import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clampDetailPoint,
  defaultInspectorLayout,
  detailSelectionRect,
  fitInspector,
  readInspectorLayout,
  saveInspectorLayout,
} from "./detail-inspector";
afterEach(() => vi.unstubAllGlobals());
describe("canvas detail inspection", () => {
  it("keeps the sampled rectangle inside the original image at every edge", () => {
    for (const x of [-1, 0, 0.5, 1, 2])
      for (const y of [-1, 0, 0.5, 1, 2]) {
        const rect = detailSelectionRect({ x, y }, { width: 0.2, height: 0.1 });
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(1);
        expect(rect.y + rect.height).toBeLessThanOrEqual(1);
      }
    expect(clampDetailPoint({ x: 0, y: 1 }, { width: 0.2, height: 0.1 })).toEqual({
      x: 0.1,
      y: 0.95,
    });
    expect(detailSelectionRect({ x: 0, y: 1 }, { width: 2, height: 3 })).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });
  it("docks on the right and keeps a moved window reachable after a viewport shrinks", () => {
    expect(fitInspector(defaultInspectorLayout, { width: 900, height: 600 })).toEqual({
      width: 320,
      height: 280,
      x: 580,
      y: 0,
    });
    expect(
      fitInspector({ width: 620, height: 500, x: 700, y: 400 }, { width: 350, height: 300 }),
    ).toEqual({ width: 240, height: 204, x: 110, y: 96 });
    expect(
      fitInspector({ width: 10, height: 10, x: -20, y: -20 }, { width: 900, height: 600 }),
    ).toEqual({ width: 240, height: 200, x: 0, y: 0 });
    expect(fitInspector(defaultInspectorLayout, { width: 200, height: 180 })).toEqual({
      width: 200,
      height: 180,
      x: 0,
      y: 0,
    });
  });
  it("caps previously enlarged windows on smaller screens while preserving room for the photo", () => {
    const rect = fitInspector({ width: 640, height: 560, y: 0 }, { width: 660, height: 420 });
    expect(rect.width).toBeLessThanOrEqual(320);
    expect(rect.height).toBeLessThanOrEqual(286);
    expect(rect.y).toBe(0);
    expect(rect.x + rect.width).toBe(660);
  });
  it("persists window preferences independently of photo adjustment settings", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key),
      setItem: (key: string, value: string) => values.set(key, value),
    });
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
    saveInspectorLayout({ x: 120, y: 30, width: 480, height: 400 });
    expect(readInspectorLayout()).toEqual({ x: 120, y: 30, width: 480, height: 400 });
    values.set(
      "rawer.detail-inspector.layout.v1",
      JSON.stringify({ width: "480", height: 400, y: 20 }),
    );
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
    values.set("rawer.detail-inspector.layout.v1", "bad json");
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
  });
  it("works when browser preference storage is unavailable", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
    expect(() => saveInspectorLayout(defaultInspectorLayout)).not.toThrow();
  });
});
