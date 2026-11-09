import { describe, it, expect, vi } from "vite-plus/test";
import { RawPreviewPool } from "./raw-preview-cache";
import type { RawPreviewInfo } from "./raw-engine";
import type { RawPreviewFrame } from "./raw-preview-renderer";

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
  let revision = 0;
  const render = vi.fn(
    () => ({ canvas: {} as HTMLCanvasElement, revision: ++revision }) as RawPreviewFrame,
  );
  const deps = {
    prepare: vi.fn(async (_assetId: string) => info),
    pixels: vi.fn(async () => new ArrayBuffer(1)),
    createRenderer: vi.fn(() => ({ render, dispose, estimatedBytes: 500 })),
  };
  return { deps, render, dispose };
}
describe("bounded original-resolution RAW resources", () => {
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
