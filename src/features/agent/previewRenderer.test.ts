import { afterEach, expect, it, vi } from "vite-plus/test";
import { AgentPreviewRenderer } from "./previewRenderer";
import { defaultGeometry, type GeometrySettings } from "@rawer/shared";
import {
  attachPhotoEditorState,
  applyPhotoParameterEdit,
  createPhotoEditorState,
} from "@/features/editor/editor-parameters";

const { renders, sources, oldFrame, newFrame, maskFrame } = vi.hoisted(() => ({
  renders: vi.fn(),
  sources: [] as unknown[],
  oldFrame: { width: 800, height: 600, label: "old" },
  newFrame: { width: 1920, height: 1080, label: "new" },
  maskFrame: { width: 1920, height: 1080, label: "before masks" },
}));
vi.mock("@/features/editor/raw-preview-cache", () => ({
  RawPreviewResource: class {
    listener?: (value: unknown) => void;
    subscribe(listener: (value: unknown) => void) {
      this.listener = listener;
      listener({ busy: false, frame: { canvas: oldFrame } });
      return () => {
        this.listener = undefined;
      };
    }
    request(values: unknown) {
      renders(values);
      queueMicrotask(() =>
        this.listener?.({ busy: false, frame: { canvas: newFrame, maskSource: maskFrame } }),
      );
    }
    start() {
      return Promise.resolve();
    }
    dispose() {
      this.listener = undefined;
    }
  },
}));
vi.mock("@/features/editor/bitmap-preview-renderer", () => ({
  BitmapPreviewRenderer: class {
    render(_image: unknown, values: unknown) {
      renders(values);
      return { canvas: newFrame };
    }
    dispose() {}
  },
}));

function environment() {
  sources.length = 0;
  renders.mockClear();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("HTMLImageElement", class {});
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: (source: unknown) => sources.push(source),
        scale: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        getImageData: (_x: number, _y: number, width: number, height: number) => {
          const data = new Uint8ClampedArray(width * height * 4);
          for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
              const offset = (y * width + x) * 4;
              data.fill(y > height * 0.24 + 0.2 * x ? 230 : 20, offset, offset + 3);
              data[offset + 3] = 255;
            }
          return { width, height, data };
        },
        createImageData: (width: number, height: number) => ({
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4),
        }),
        putImageData: vi.fn(),
      }),
      toDataURL: () => "data:image/jpeg;base64,/9j/2Q==",
    }),
  });
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 1920;
      naturalHeight = 1080;
      crossOrigin = "";
      onload?: () => void;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
}
afterEach(() => vi.unstubAllGlobals());
it("waits for the requested RAW frame instead of sending a stale published frame", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const photo = attachPhotoEditorState({
    id: "raw",
    name: "photo.ARW",
    isRaw: true,
    assetId: "original",
  });
  const snapshot = await renderer.render(photo);
  expect(sources[0]).toBe(newFrame);
  expect(sources).not.toContain(oldFrame);
  expect(snapshot.image.width).toBe(1600);
  expect(snapshot.image.height).toBe(900);
  expect(snapshot.analysis?.frame).toEqual({ width: 1600, height: 900 });
  expect(snapshot.analysis?.histogram.luma).toHaveLength(32);
  expect(snapshot.analysis?.regions).toHaveLength(9);
  expect(snapshot.analysis?.histogram.mean).toBeGreaterThan(0);
  const {
    masks: _masks,
    retouch: _retouch,
    blemishes: _blemishes,
    ...agentValues
  } = photo.editorState!.values;
  expect(snapshot.parameters).toEqual(agentValues);
  renderer.dispose();
});

it("reads the uncropped RAW pixels for detection and reuses them for a crop-only preview", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const photo = attachPhotoEditorState({
    id: "raw",
    name: "photo.ARW",
    isRaw: true,
    assetId: "original",
  });
  await renderer.render(photo);
  const crop = { ...photo.editorState!.values.crop, x: 0.25, width: 0.5 };
  const cropped = applyPhotoParameterEdit(photo, undefined, {
    type: "agent",
    changes: { crop },
  })!.photo;
  const readPixels = vi.fn();
  const snapshot = await renderer.render(cropped, false, readPixels);
  expect(readPixels.mock.lastCall?.[0]).toMatchObject({ width: 512, height: 288 });
  expect(snapshot.image).toMatchObject({ width: 960, height: 1080 });
  expect(snapshot.analysis?.frame).toEqual({ width: 960, height: 1080 });
  expect(renders).toHaveBeenCalledOnce();
  renderer.dispose();
});

it("reads smart-mask pixels from the cached frame before masks and crop", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const base = attachPhotoEditorState({
    id: "raw",
    name: "photo.ARW",
    isRaw: true,
    assetId: "original",
  });
  const crop = { ...base.editorState!.values.crop, x: 0.25, width: 0.5 };
  const photo = applyPhotoParameterEdit(base, undefined, {
    type: "agent",
    changes: { crop },
  })!.photo;
  expect((await renderer.render(photo)).image).toMatchObject({ width: 960, height: 1080 });
  sources.length = 0;
  const readMaskPixels = vi.fn();
  await renderer.render(photo, false, undefined, readMaskPixels);
  expect(sources).toEqual([maskFrame]);
  expect(readMaskPixels).toHaveBeenCalledWith(expect.objectContaining({ width: 768, height: 432 }));
  expect(renders).toHaveBeenCalledOnce();
  renderer.dispose();
});

it("renders manual orientation and reports the effective constrained crop", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const geometry: GeometrySettings = {
    ...defaultGeometry,
    orientation: { turns: 1, flipX: false, flipY: false },
    scale: 80,
    constrainCrop: true,
  };
  const photo = attachPhotoEditorState({
    id: "jpg",
    name: "photo.jpg",
    previewUrl: "blob:original",
  });
  const state = createPhotoEditorState(photo);
  const edited = applyPhotoParameterEdit(photo, undefined, {
    type: "parameters",
    state: { ...state, geometry },
  })!.photo;
  const snapshot = await renderer.render(edited);
  expect(snapshot.geometry).toEqual(geometry);
  expect(snapshot.sourceAspect).toBe(1920 / 1080);
  expect(snapshot.image).toMatchObject({ width: 720, height: 1280 });
  expect(snapshot.parameters.crop).toEqual(state.values.crop);
  expect(snapshot.renderedCrop).toMatchObject({
    width: expect.closeTo(0.8),
    height: expect.closeTo(0.8),
  });
  renderer.dispose();
});

it("computes Upright with the real geometry algorithm from the rendered frame", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const photo = attachPhotoEditorState({
    id: "raw",
    name: "photo.ARW",
    isRaw: true,
    assetId: "original",
  });
  const edited = applyPhotoParameterEdit(photo, undefined, {
    type: "agent",
    changes: { geometry: { ...defaultGeometry, upright: "level" } },
  })!.photo;
  const snapshot = await renderer.render(edited, true);
  expect(snapshot.geometry?.upright).toBe("level");
  expect(Math.abs(snapshot.geometry?.correction?.[3] ?? 0)).toBeGreaterThan(0.1);
  expect(sources[0]).toBe(newFrame);
  renderer.dispose();
});
it("renders each bitmap edit from its original source and sends matching parameters", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const photo = attachPhotoEditorState({
    id: "jpg",
    name: "photo.jpg",
    isRaw: false,
    previewUrl: "blob:original",
  });
  await renderer.render(photo);
  const edited = applyPhotoParameterEdit(photo, undefined, {
    type: "agent",
    changes: { light: { exposure: 1 } },
  })!.photo;
  const snapshot = await renderer.render(edited);
  expect(renders).toHaveBeenCalledTimes(2);
  expect(renders.mock.calls[1][0].exposure).toBe(1);
  expect(snapshot.parameters.light.exposure).toBe(1);
  expect(sources.filter((source) => source === newFrame)).toHaveLength(2);
  expect(sources).not.toContain(oldFrame);
  renderer.dispose();
});

it("renders a cropped bitmap while sending the full frame aspect", async () => {
  environment();
  const renderer = new AgentPreviewRenderer();
  const photo = attachPhotoEditorState({
    id: "jpg",
    name: "photo.jpg",
    previewUrl: "blob:original",
  });
  const crop = { x: 0.275, y: 0, width: 0.45, height: 1, angle: 0, aspect: 0.8, locked: true };
  const edited = applyPhotoParameterEdit(photo, undefined, {
    type: "agent",
    changes: { crop },
  })!.photo;
  const snapshot = await renderer.render(edited);
  expect(snapshot.image).toMatchObject({ width: 864, height: 1080 });
  expect(snapshot.sourceAspect).toBe(1920 / 1080);
  expect(snapshot.parameters.crop).toEqual(crop);
  expect(sources[0]).toBe(newFrame);
  renderer.dispose();
});
