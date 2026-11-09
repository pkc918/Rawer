import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { SystemRawPreviewSession, systemRawKey } from "./system-raw-session";
import type { RawPreviewInfo, RawPreviewState } from "./raw-engine";
import { defaultAdjustments } from "./editor-state";

const info: RawPreviewInfo = {
  engineVersion: 1,
  width: 2,
  height: 1,
  previewWidth: 2,
  previewHeight: 1,
  camera: "Sony",
  warnings: [],
  fragmentShader: "",
  systemRendered: true,
};
function packet() {
  const buffer = new ArrayBuffer(40);
  const header = new DataView(buffer);
  [0x31525752, 2, 1, 3].forEach((v, i) => header.setUint32(i * 4, v, true));
  return buffer;
}
function deferred() {
  let resolve!: (bytes: ArrayBuffer) => void;
  return {
    promise: new Promise<ArrayBuffer>((yes) => {
      resolve = yes;
    }),
    resolve: (bytes: ArrayBuffer) => resolve(bytes),
  };
}
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
afterEach(() => vi.useRealTimers());
describe("sensor-backed system RAW editing", () => {
  it("distinguishes primary RAW edits from secondary display effects", () => {
    expect(systemRawKey(defaultAdjustments)).toBe(
      systemRawKey({ ...defaultAdjustments, clarity: 50 }),
    );
    expect(systemRawKey(defaultAdjustments)).not.toBe(
      systemRawKey({ ...defaultAdjustments, exposure: 1 }),
    );
    expect(systemRawKey({ ...defaultAdjustments, temperatureKelvin: 6000 })).toBe(
      systemRawKey({ ...defaultAdjustments, temperatureKelvin: 6000, temperature: 80 }),
    );
  });
  it("drops superseded native pixels and reuses the float input for secondary edits", async () => {
    vi.useFakeTimers();
    const first = deferred(),
      second = deferred();
    const pixels = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const frame = { canvas: {} as HTMLCanvasElement, revision: 1 };
    const renderer = { render: vi.fn(() => frame), uploadPixels: vi.fn(), dispose: vi.fn() };
    const createRenderer = vi.fn(() => renderer);
    const publish = vi.fn<(state: RawPreviewState) => void>();
    const session = new SystemRawPreviewSession("photo", info, publish, { pixels, createRenderer });
    session.start(defaultAdjustments);
    session.request({ ...defaultAdjustments, exposure: 1 });
    session.request({ ...defaultAdjustments, exposure: 2 });
    first.resolve(packet());
    await flush();
    expect(createRenderer).not.toHaveBeenCalled();
    expect(pixels).toHaveBeenCalledTimes(2);
    expect(pixels.mock.calls[1][1].exposure).toBe(2);
    second.resolve(packet());
    await flush();
    expect(createRenderer).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ frame, busy: false }));
    session.request({ ...defaultAdjustments, exposure: 2, clarity: 40 });
    expect(pixels).toHaveBeenCalledTimes(2);
    expect(renderer.render).toHaveBeenLastCalledWith(
      expect.objectContaining({ clarity: 40 }),
      expect.anything(),
    );
    session.dispose();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });
  it("does not publish pixels after switching photos or loop on a native failure", async () => {
    const pending = deferred();
    const publish = vi.fn();
    const createRenderer = vi.fn();
    const session = new SystemRawPreviewSession("photo", info, publish, {
      pixels: () => pending.promise,
      createRenderer,
    });
    session.start();
    session.dispose();
    const count = publish.mock.calls.length;
    pending.resolve(packet());
    await flush();
    expect(createRenderer).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledTimes(count);
    const pixels = vi.fn().mockRejectedValue(new Error("System RAW failed"));
    const failed = new SystemRawPreviewSession("other", info, publish, { pixels, createRenderer });
    failed.start();
    await flush();
    expect(pixels).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ busy: false, error: "Error: System RAW failed" }),
    );
    failed.dispose();
  });
});
