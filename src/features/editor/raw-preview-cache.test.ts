import { defaultCrop } from "./crop";
import { describe, it, expect, vi } from "vite-plus/test";
import { RawPreviewPool } from "./raw-preview-cache";
import type { RawPreviewInfo } from "./raw-engine";
import { rawEngine } from "./raw-engine";
import type { RawPreviewFrame } from "./raw-preview-renderer";
import type { PhotoAdjustments } from "@/features/projects/types";

const info: RawPreviewInfo = {
  engineVersion: 1,
  width: 4,
  height: 4,
  previewWidth: 4,
  previewHeight: 4,
  camera: "fixture",
  warnings: [],
  fragmentShader: "fixture",
};
function fixture() {
  const dispose = vi.fn();
  const invalidate = vi.fn();
  const canvas = new EventTarget() as HTMLCanvasElement;
  let revision = 0;
  const render = vi.fn(
    (_values?: PhotoAdjustments) => ({ canvas, revision: ++revision }) as RawPreviewFrame,
  );
  const deps = {
    prepare: vi.fn(async (_assetId: string) => info),
    pixels: vi.fn(async () => new ArrayBuffer(1)),
    createRenderer: vi.fn(() => ({ canvas, render, invalidate, dispose, estimatedBytes: 500 })),
  };
  return { deps, render, invalidate, dispose, canvas };
}
describe("bounded original-resolution RAW resources", () => {
  it("does not redevelop original pixels when only framing changes", async () => {
    const f = fixture();
    const requestFrame = vi.fn(() => 1);
    const pool = new RawPreviewPool({ ...f.deps, requestFrame, cancelFrame: () => {} });
    const entry = pool.acquire("crop");
    await entry.start();
    entry.request({
      exposure: 0,
      contrast: 0,
      saturation: 0,
      crop: { ...defaultCrop, x: 0.1, width: 0.8 },
    });
    expect(f.render).toHaveBeenCalledTimes(1);
    expect(requestFrame).not.toHaveBeenCalled();
    pool.dispose();
  });
  it("invalidates a cached frame after DOM attachment and redraws with the newest parameters", async () => {
    const f = fixture();
    let draw: FrameRequestCallback | undefined;
    const pool = new RawPreviewPool({
      ...f.deps,
      requestFrame: (callback) => {
        draw = callback;
        return 1;
      },
      cancelFrame: () => {
        draw = undefined;
      },
    });
    const entry = pool.acquire("a");
    await entry.start();
    entry.request({ exposure: 0.7, contrast: 0, saturation: 0 });
    entry.snapshot.frame!.onAttach!();
    expect(f.invalidate).toHaveBeenCalledTimes(1);
    expect(f.render).toHaveBeenCalledTimes(1);
    draw!(0);
    expect(f.render).toHaveBeenCalledTimes(2);
    expect(f.render.mock.calls[1][0]?.exposure).toBe(0.7);
    pool.dispose();
  });
  it("uses the completed retouch frame without scheduling an attachment redraw", async () => {
    const f = fixture();
    f.render.mockReturnValue({ canvas: f.canvas, revision: 1, needsAttachRedraw: false });
    const requestFrame = vi.fn(() => 1);
    const pool = new RawPreviewPool({ ...f.deps, requestFrame });
    const entry = pool.acquire("retouch");
    await entry.start();
    entry.snapshot.frame?.onAttach?.();
    expect(f.render).toHaveBeenCalledTimes(1);
    expect(f.invalidate).not.toHaveBeenCalled();
    expect(requestFrame).not.toHaveBeenCalled();
    pool.dispose();
  });
  it("replaces a lost GPU context with a native preview without decoding the original again", async () => {
    const f = fixture();
    const nativeRender = vi.spyOn(rawEngine, "render").mockResolvedValue(new ArrayBuffer(4));
    const pool = new RawPreviewPool(f.deps);
    try {
      const entry = pool.acquire("a");
      await entry.start();
      f.canvas.dispatchEvent(new Event("webglcontextlost"));
      expect(f.dispose).toHaveBeenCalledTimes(1);
      expect(entry.snapshot.frame).toBeUndefined();
      await vi.waitFor(() => expect(entry.snapshot.url).toMatch(/^blob:/));
      expect(entry.snapshot.busy).toBe(false);
      expect(f.deps.prepare).toHaveBeenCalledTimes(1);
      expect(f.deps.pixels).toHaveBeenCalledTimes(1);
      expect(nativeRender).toHaveBeenCalledTimes(1);
      pool.dispose();
      f.canvas.dispatchEvent(new Event("webglcontextlost"));
      expect(nativeRender).toHaveBeenCalledTimes(1);
    } finally {
      pool.dispose();
      nativeRender.mockRestore();
    }
  });
  it("renders only the newest request per frame and cancels pending draws on disposal", async () => {
    const f = fixture();
    const callbacks = new Map<number, FrameRequestCallback>();
    let id = 0;
    const pool = new RawPreviewPool({
      ...f.deps,
      requestFrame: (callback) => {
        callbacks.set(++id, callback);
        return id;
      },
      cancelFrame: (key) => {
        callbacks.delete(key);
      },
    });
    const entry = pool.acquire("a");
    await entry.start();
    for (let i = 0; i < 100; i++) entry.request({ exposure: i / 100, contrast: 0, saturation: 0 });
    expect(f.render).toHaveBeenCalledTimes(1);
    expect(callbacks.size).toBe(1);
    callbacks.values().next().value!(0);
    callbacks.clear();
    expect(f.render).toHaveBeenCalledTimes(2);
    expect(f.render.mock.calls[1]?.[0]).toMatchObject({ exposure: 0.99 });
    entry.request({ exposure: 1, contrast: 0, saturation: 0 });
    pool.dispose();
    expect(callbacks.size).toBe(0);
    expect(f.deps.prepare).toHaveBeenCalledTimes(1);
    expect(f.deps.pixels).toHaveBeenCalledTimes(1);
  });
  it("redraws the latest values when a photo is reselected after cancelling a queued frame", async () => {
    const f = fixture();
    const callbacks = new Map<number, FrameRequestCallback>();
    let id = 0;
    const pool = new RawPreviewPool({
      ...f.deps,
      requestFrame: (callback) => {
        callbacks.set(++id, callback);
        return id;
      },
      cancelFrame: (key) => {
        callbacks.delete(key);
      },
    });
    const entry = pool.acquire("a");
    const unsubscribe = entry.subscribe(() => {});
    await entry.start();
    const values = { exposure: 1, contrast: 0, saturation: 0 };
    entry.request(values);
    unsubscribe();
    expect(callbacks.size).toBe(0);
    entry.subscribe(() => {});
    entry.request(values);
    expect(callbacks.size).toBe(1);
    callbacks.values().next().value!(0);
    callbacks.clear();
    expect(f.render.mock.calls[f.render.mock.calls.length - 1]?.[0]).toMatchObject(values);
    expect(f.render).toHaveBeenCalledTimes(2);
    pool.dispose();
  });
  it("switches A/B/A without preparing, transferring or constructing a renderer again", async () => {
    const f = fixture();
    const pool = new RawPreviewPool(f.deps, 2, 1000);
    const a = pool.acquire("a");
    await a.start();
    const b = pool.acquire("b");
    await b.start();
    expect(pool.acquire("a")).toBe(a);
    await a.start();
    a.request({ exposure: 1, contrast: 0, saturation: 0 });
    expect(a.snapshot.busy).toBe(false);
    expect(a.snapshot.frame).toBeDefined();
    expect(f.deps.prepare).toHaveBeenCalledTimes(2);
    expect(f.deps.pixels).toHaveBeenCalledTimes(2);
    expect(f.deps.createRenderer).toHaveBeenCalledTimes(2);
    expect(f.dispose).not.toHaveBeenCalled();
    pool.dispose();
    expect(f.dispose).toHaveBeenCalledTimes(2);
  });
  it("evicts the least recently used inactive resource at count or byte limits", async () => {
    const f = fixture();
    const pool = new RawPreviewPool(f.deps, 2, 700);
    const a = pool.acquire("a");
    await a.start();
    const b = pool.acquire("b");
    await b.start();
    expect(f.dispose).toHaveBeenCalledTimes(1);
    expect(pool.acquire("a")).not.toBe(a);
    pool.dispose();
  });
  it("does not publish an evicted photo's late decode into the selected photo", async () => {
    const f = fixture();
    let resolveA!: (value: RawPreviewInfo) => void;
    f.deps.prepare.mockImplementation((id) =>
      id === "a"
        ? new Promise<RawPreviewInfo>((resolve) => {
            resolveA = resolve;
          })
        : Promise.resolve(info),
    );
    const pool = new RawPreviewPool(f.deps, 1, 1000);
    const a = pool.acquire("a");
    const listener = vi.fn();
    a.subscribe(listener);
    const pending = a.start();
    const b = pool.acquire("b");
    await b.start();
    const count = listener.mock.calls.length;
    resolveA(info);
    await pending;
    expect(listener).toHaveBeenCalledTimes(count);
    expect(f.deps.pixels).toHaveBeenCalledTimes(1);
    expect(b.snapshot.assetId).toBe("b");
    pool.dispose();
  });
});
