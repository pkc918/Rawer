import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clampDetailPoint,
  defaultInspectorLayout,
  detailSelectionRect,
  fitInspector,
  inspectorToolbarHeight,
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
  it("keeps the default preview square and the window near 12% of the usable canvas", () => {
    for (const bounds of [
      { width: 900, height: 600 },
      { width: 660, height: 420 },
      { width: 568, height: 390 },
      { width: 1500, height: 900 },
    ]) {
      const rect = fitInspector(defaultInspectorLayout, bounds);
      expect(rect.height - inspectorToolbarHeight).toBe(rect.width);
      expect(rect.width).toBeLessThanOrEqual(240);
      expect(rect.height).toBeLessThanOrEqual(272);
      expect(rect.x + rect.width).toBe(bounds.width);
      expect(rect.y).toBe(0);
      expect((rect.width * rect.height) / (bounds.width * bounds.height)).toBeLessThan(0.16);
      expect((rect.height - inspectorToolbarHeight - 2) / rect.height).toBeGreaterThan(0.8);
    }
  });
  it("clamps moved windows after shrinking the canvas and keeps an explicit enlarged size bounded", () => {
    const bounds = { width: 660, height: 420 };
    const compact = fitInspector(defaultInspectorLayout, bounds);
    const enlarged = fitInspector(
      { width: 620, height: 500, x: 700, y: 400, manualSize: true },
      bounds,
    );
    expect(enlarged.width * enlarged.height).toBeGreaterThan(compact.width * compact.height);
    expect(enlarged.width * enlarged.height).toBeLessThanOrEqual(
      bounds.width * bounds.height * 0.25,
    );
    expect(enlarged.x + enlarged.width).toBe(bounds.width);
    expect(enlarged.y + enlarged.height).toBe(bounds.height);
    const tiny = fitInspector(defaultInspectorLayout, { width: 200, height: 180 });
    expect(tiny.width).toBeLessThanOrEqual(200);
    expect(tiny.height).toBeLessThanOrEqual(180);
    expect(tiny.height - inspectorToolbarHeight).toBe(tiny.width);
  });
  it("returns to compact square sizing after explicit enlargement without losing its position", () => {
    const bounds = { width: 1000, height: 700 };
    const original = fitInspector({ ...defaultInspectorLayout, x: 120, y: 30 }, bounds);
    const collapsed = fitInspector(
      { width: 620, height: 500, x: 120, y: 30, manualSize: undefined },
      bounds,
    );
    expect(collapsed).toEqual(original);
  });
  it("persists window preferences independently of photo adjustment settings", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key),
      setItem: (key: string, value: string) => values.set(key, value),
    });
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
    saveInspectorLayout({ x: 120, y: 30, width: 480, height: 400, manualSize: true });
    expect(readInspectorLayout()).toEqual({
      x: 120,
      y: 30,
      width: 480,
      height: 400,
      manualSize: true,
    });
    values.set(
      "rawer.detail-inspector.layout.v2",
      JSON.stringify({ width: "480", height: 400, y: 20 }),
    );
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
    values.set("rawer.detail-inspector.layout.v2", "bad json");
    expect(readInspectorLayout()).toEqual(defaultInspectorLayout);
  });
  it("migrates old oversized preferences to a compact square while preserving the position", () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key.endsWith("v1") ? JSON.stringify({ width: 480, height: 400, x: 50, y: 10 }) : null,
    });
    expect(readInspectorLayout()).toMatchObject({ ...defaultInspectorLayout, x: 50, y: 10 });
    expect(readInspectorLayout().manualSize).toBeUndefined();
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
