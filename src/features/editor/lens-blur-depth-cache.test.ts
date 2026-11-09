import { describe, expect, it } from "vite-plus/test";
import { buildDepthGrid, LensDepthCache, resolveLensBlur, type DepthStroke } from "./lens-blur";
const stroke = (mode: "focus" | "blur", x: number): DepthStroke => ({
  mode,
  size: 30,
  feather: 65,
  points: [{ x, y: 0.4 }],
});
describe("incremental lens depth cache", () => {
  it("matches stateless export after appends, new strokes, undo, reset and reconfiguration", () => {
    const cache = new LensDepthCache();
    let settings = resolveLensBlur({
      enabled: true,
      source: "map",
      depthMap: { width: 2, height: 2, values: [0, 0.3, 0.7, 1] },
      strokes: [stroke("focus", 0.3)],
    });
    const check = () =>
      expect(cache.read(settings, 1.5).values).toEqual(buildDepthGrid(settings, 1.5).values);
    check();
    const first = cache.read(settings, 1.5),
      original = first.values.slice();
    expect(cache.read({ ...settings, amount: 90 }, 1.5)).toBe(first);
    for (let i = 0; i < 8; i++) {
      const last = settings.strokes[settings.strokes.length - 1];
      settings = {
        ...settings,
        strokes: [
          ...settings.strokes.slice(0, -1),
          { ...last, points: [...last.points, { x: 0.32 + i * 0.04, y: 0.4 + i * 0.01 }] },
        ],
      };
      check();
    }
    expect(first.values).toEqual(original);
    settings = { ...settings, strokes: [...settings.strokes, stroke("blur", 0.5)] };
    check();
    settings = { ...settings, strokes: settings.strokes.slice(0, -1) };
    check();
    settings = { ...settings, focusNear: 30, focusFar: 60 };
    check();
    settings = { ...settings, invert: true };
    check();
    settings = structuredClone(settings);
    check();
    settings = { ...settings, strokes: [] };
    check();
  });
  it("uses the same side-aware feather for cached live strokes and export", () => {
    const cache = new LensDepthCache();
    const p = resolveLensBlur({
      focusNear: 40,
      focusFar: 60,
      source: "map",
      depthMap: { width: 2, height: 1, values: [0, 1] },
    });
    const first = stroke("blur", 0.5);
    const initial = { ...p, strokes: [first] };
    cache.read(initial);
    const grown = { ...p, strokes: [{ ...first, points: [...first.points, { x: 0.7, y: 0.5 }] }] };
    expect(cache.read(grown).values).toEqual(buildDepthGrid(grown).values);
    const overlap = { ...p, strokes: [...grown.strokes, stroke("blur", 0.6)] };
    expect(cache.read(overlap).values).toEqual(buildDepthGrid(overlap).values);
    const moved = { ...overlap, focusNear: 0, focusFar: 20 };
    expect(cache.read(moved).values).toEqual(buildDepthGrid(moved).values);
  });
  it("rebuilds the current mask when a long path is compacted or the brush changes", () => {
    const cache = new LensDepthCache(),
      p = resolveLensBlur({ strokes: [stroke("blur", 0.2)] });
    cache.read(p);
    for (const patch of [
      {
        points: [
          { x: 0.4, y: 0.4 },
          { x: 0.8, y: 0.6 },
        ],
      },
      { size: 10 },
      { feather: 0 },
      { mode: "focus" as const },
    ]) {
      const next = { ...p, strokes: [{ ...p.strokes[0], ...patch }] };
      expect(cache.read(next).values).toEqual(buildDepthGrid(next).values);
    }
  });
});
