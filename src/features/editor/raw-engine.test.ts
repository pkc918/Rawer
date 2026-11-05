import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { engineAdjustments, hasAdjustments } from "./adjustments";
import { RawPreviewSession, type RawPreviewInfo, type RawPreviewState } from "./raw-engine";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";

const baseline = { exposure: 0, contrast: 0, saturation: 0 };
const info: RawPreviewInfo = {
  engineVersion: 1,
  width: 6000,
  height: 4000,
  previewWidth: 1600,
  previewHeight: 1067,
  baselinePath: "/baseline.png",
  camera: "Canon",
  warnings: [],
  fragmentShader: "",
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
afterEach(() => vi.useRealTimers());

describe("versioned RAW edit parameters", () => {
  it("migrates old defaults and rejects unsupported versions and non-finite tool input", () => {
    expect(engineAdjustments(baseline)).toMatchObject({
      engineVersion: 1,
      temperature: 0,
      shadows: 0,
    });
    expect(hasAdjustments({ ...baseline, engineVersion: 1 })).toBe(false);
    expect(() => engineAdjustments({ ...baseline, engineVersion: 2 })).toThrow();
    expect(() => engineAdjustments({ ...baseline, temperature: NaN })).toThrow();
    expect(() => engineAdjustments({ ...baseline, exposure: 6 })).toThrow();
  });
  it("retains white balance and tone edits through undo, redo and reset", () => {
    const a = createPhotoEditHistory();
    const values = { ...baseline, engineVersion: 1, temperature: 35, shadows: 40 };
    const b = photoEditHistoryReducer(a, { type: "adjust", adjustments: values });
    expect(b.present).toEqual(values);
    const undone = photoEditHistoryReducer(b, { type: "undo" });
    expect(hasAdjustments(undone.present)).toBe(false);
    expect(photoEditHistoryReducer(undone, { type: "redo" }).present).toEqual(values);
    expect(hasAdjustments(photoEditHistoryReducer(b, { type: "reset" }).present)).toBe(false);
  });
});

describe("RAW preview scheduling", () => {
  it("coalesces requests, drops stale results and releases URLs on replacement and disposal", async () => {
    vi.useFakeTimers();
    const first = deferred<ArrayBuffer>();
    const second = deferred<ArrayBuffer>();
    const third = deferred<ArrayBuffer>();
    const render = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    const publish = vi.fn<(state: RawPreviewState) => void>();
    const createUrl = vi.fn().mockReturnValueOnce("blob:new").mockReturnValueOnce("blob:final");
    const revokeUrl = vi.fn();
    const session = new RawPreviewSession("photo", publish, {
      prepare: async () => info,
      render,
      createUrl,
      revokeUrl,
    });
    session.request(baseline);
    await session.start();
    expect(render).toHaveBeenCalledTimes(1);
    session.request({ ...baseline, exposure: 1 });
    session.request({ ...baseline, exposure: 2 });
    await vi.advanceTimersByTimeAsync(100);
    expect(render).toHaveBeenCalledTimes(1);
    first.resolve(new ArrayBuffer(1));
    await flush();
    expect(createUrl).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledTimes(2);
    expect(render.mock.calls[1][1].exposure).toBe(2);
    second.resolve(new ArrayBuffer(2));
    await flush();
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "blob:new", busy: false }),
    );
    session.request({ ...baseline, temperature: 20 });
    await vi.advanceTimersByTimeAsync(80);
    third.resolve(new ArrayBuffer(3));
    await flush();
    expect(revokeUrl).toHaveBeenCalledWith("blob:new");
    session.dispose();
    expect(revokeUrl).toHaveBeenCalledWith("blob:final");
  });

  it("does not render invalid versions or publish after switching photos", async () => {
    const prepare = deferred<RawPreviewInfo>();
    const render = vi.fn();
    const publish = vi.fn();
    const session = new RawPreviewSession("old", publish, {
      prepare: () => prepare.promise,
      render,
      createUrl: vi.fn(),
      revokeUrl: vi.fn(),
    });
    session.request({ ...baseline, engineVersion: 9 });
    const start = session.start();
    prepare.resolve(info);
    await start;
    expect(render).not.toHaveBeenCalled();
    expect(publish.mock.calls[publish.mock.calls.length - 1]?.[0].error).toContain("版本");
    session.dispose();
    publish.mockClear();
    session.request(baseline);
    expect(publish).not.toHaveBeenCalled();
  });
});
