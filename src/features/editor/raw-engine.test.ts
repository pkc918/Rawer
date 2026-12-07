import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import type { Channel } from "@tauri-apps/api/core";
import { changeOrientation, defaultGeometry } from "./geometry";
import { defaultCrop } from "./crop";
import { engineAdjustments, hasAdjustments } from "./adjustments";
import {
  invokeRawBytes,
  rawEngine,
  RawPreviewSession,
  type RawPreviewInfo,
  type RawPreviewState,
} from "./raw-engine";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";

const baseline = { exposure: 0, contrast: 0, saturation: 0 };
const info: RawPreviewInfo = {
  engineVersion: 1,
  width: 6000,
  height: 4000,
  previewWidth: 1600,
  previewHeight: 1067,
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

describe("native binary image transfer", () => {
  beforeEach(() => vi.stubGlobal("window", { crypto: globalThis.crypto }));
  afterEach(() => {
    clearMocks();
    vi.unstubAllGlobals();
  });

  it("waits for original binary pixels even when the command acknowledgement arrives first", async () => {
    let channel!: Channel<ArrayBuffer>;
    mockIPC((_command, args) => {
      channel = (args as { onPixels: Channel<ArrayBuffer> }).onPixels;
      return null;
    });
    const publish = vi.fn();
    const pending = invokeRawBytes("load_raw_preview_pixels", { assetId: "photo" }).then(publish);
    await flush();
    expect(publish).not.toHaveBeenCalled();
    const bytes = new ArrayBuffer(4096);
    channel.onmessage(bytes);
    await pending;
    expect(publish).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it("exports a rotated, constrained crop in oriented coordinates", async () => {
    const calls = vi.fn((command: string, _args: unknown) =>
      command === "prepare_raw_photo" ? info : "edited.png",
    );
    mockIPC(calls);
    const geometry = {
      ...defaultGeometry,
      orientation: changeOrientation(undefined, "right"),
      constrainCrop: true,
      scale: 75,
    };
    const options = { fileName: "Mountain edit", format: "jpeg", directory: "/exports" } as const;
    await expect(
      rawEngine.export("photo", options, { ...baseline, crop: defaultCrop, geometry }),
    ).resolves.toBe("edited.png");
    expect(calls).toHaveBeenNthCalledWith(1, "prepare_raw_photo", { assetId: "photo" });
    expect(calls).toHaveBeenNthCalledWith(2, "export_raw_photo", {
      assetId: "photo",
      options,
      adjustments: expect.objectContaining({
        transpose: true,
        crop: expect.objectContaining({
          width: expect.closeTo(0.75),
          height: expect.closeTo(0.75),
        }),
        geometry: expect.arrayContaining([expect.closeTo(1 / 0.75)]),
      }),
    });
  });

  it("delivers binary pixels before acknowledgement and propagates native failures", async () => {
    const bytes = new ArrayBuffer(32);
    mockIPC((_command, args) => {
      (args as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(bytes);
      return null;
    });
    expect(await invokeRawBytes("render_raw_preview", {})).toBe(bytes);
    mockIPC(() => {
      throw new Error("原片读取失败");
    });
    await expect(invokeRawBytes("load_raw_preview_pixels", {})).rejects.toThrow("原片读取失败");
  });
});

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
