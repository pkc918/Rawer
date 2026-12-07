import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { geometryMatrix, hasGeometry, invertGeometry, transposePhoto } from "./geometry";
import { constrainGeometryCrop, resolveCrop } from "./crop";
import { retouchStrokes } from "./retouch";
import type { PhotoExportOptions } from "./export-options";
import { engineAdjustments } from "./adjustments";
import type { RawParameters } from "./raw-parameters";
import type { RawWhiteBalanceCalibration } from "./white-balance";
import type { RawPreviewFrame } from "./raw-preview-renderer";
import type { RawCameraLook } from "./camera-look";

export type RawPreviewInfo = {
  engineVersion: number;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  camera: string;
  warnings: string[];
  fragmentShader: string;
  rawParameters?: RawParameters | null;
  whiteBalance?: RawWhiteBalanceCalibration | null;
  systemRendered?: boolean;
  baseDeveloped?: boolean;
  cameraLook?: RawCameraLook | null;
};

export function nativeRawPhoto(photo?: ProjectPhoto): boolean {
  return Boolean(photo?.isRaw && photo.assetId && isTauri());
}

/** Binary channels avoid expanding full-resolution pixels into JSON arrays on
 * the WebView postMessage path. The command acknowledgement is not the image. */
export function invokeRawBytes(
  command: string,
  args: Record<string, unknown>,
): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const onPixels = new Channel<ArrayBuffer>();
    onPixels.onmessage = (bytes) => {
      if (bytes instanceof ArrayBuffer) resolve(bytes);
      else reject(new Error("原尺寸图像传输格式无效"));
    };
    void invoke(command, { ...args, onPixels }).catch(reject);
  });
}

function nativeAdjustments(adjustments?: PhotoAdjustments) {
  const { retouch, blemishes, geometry: _geometry, ...values } = engineAdjustments(adjustments);
  const strokes = retouchStrokes({ retouch, blemishes });
  return { ...values, ...(strokes.length ? { retouch: strokes } : {}) };
}

export const rawEngine = {
  prepare: (assetId: string) => invoke<RawPreviewInfo>("prepare_raw_photo", { assetId }),
  detailPixels: (
    assetId: string,
    centerX: number,
    centerY: number,
    width: number,
    height: number,
    adjustments?: PhotoAdjustments,
  ) =>
    invokeRawBytes("load_raw_detail_pixels", {
      assetId,
      centerX,
      centerY,
      width,
      height,
      adjustments: nativeAdjustments(adjustments),
    }),
  pixels: (assetId: string, adjustments?: PhotoAdjustments) =>
    invokeRawBytes("load_raw_preview_pixels", {
      assetId,
      adjustments: nativeAdjustments(adjustments),
    }),
  render: (assetId: string, adjustments: PhotoAdjustments) =>
    invokeRawBytes("render_raw_preview", {
      assetId,
      adjustments: nativeAdjustments(adjustments),
    }),
  export: async (assetId: string, options: PhotoExportOptions, adjustments?: PhotoAdjustments) => {
    const native = nativeAdjustments(adjustments);
    let inverse;
    const geometry = adjustments?.geometry;
    const transpose = transposePhoto(geometry);
    if (hasGeometry(geometry)) {
      const { width, height } = await rawEngine.prepare(assetId);
      const matrix = geometryMatrix(geometry, width / height);
      inverse = matrix && invertGeometry(matrix);
      if (inverse && geometry?.constrainCrop)
        native.crop = constrainGeometryCrop(
          resolveCrop(native.crop),
          inverse,
          transpose ? height / width : width / height,
        );
    }
    return invoke<string>("export_raw_photo", {
      assetId,
      options,
      adjustments: { ...native, ...(inverse ? { geometry: inverse, transpose } : {}) },
    });
  },
};

export type RawPreviewState = {
  assetId: string;
  info?: RawPreviewInfo;
  url?: string;
  busy: boolean;
  stage?: "decode" | "transfer" | "render";
  error?: string;
  frame?: RawPreviewFrame;
};

type Dependencies = Pick<typeof rawEngine, "prepare" | "render"> & {
  createUrl: (bytes: ArrayBuffer) => string;
  revokeUrl: (url: string) => void;
};

/** One render in flight per session. Coalesce edits and never publish stale pixels. */
export class RawPreviewSession {
  private disposed = false;
  private running = false;
  private initialized = false;
  private revision = 0;
  private renderedRevision = -1;
  private valid = true;
  private timer?: ReturnType<typeof setTimeout>;
  private values = engineAdjustments();
  private state: RawPreviewState;

  constructor(
    private assetId: string,
    private publish: (state: RawPreviewState) => void,
    private dependencies: Dependencies = {
      ...rawEngine,
      createUrl: (bytes) => URL.createObjectURL(new Blob([bytes], { type: "image/png" })),
      revokeUrl: (url) => URL.revokeObjectURL(url),
    },
  ) {
    this.state = { assetId, busy: true, stage: "decode" };
  }

  async start(prepared?: RawPreviewInfo) {
    try {
      const info = prepared ?? (await this.dependencies.prepare(this.assetId));
      if (this.disposed) return;
      this.initialized = true;
      this.update({ info, stage: "render" });
      void this.render();
    } catch (error) {
      if (!this.disposed) this.update({ busy: false, error: String(error) });
    }
  }

  request(values?: PhotoAdjustments) {
    if (this.disposed) return;
    this.revision++;
    clearTimeout(this.timer);
    try {
      this.values = engineAdjustments(values);
      this.valid = true;
    } catch (error) {
      this.valid = false;
      this.update({ busy: false, error: String(error) });
      return;
    }
    this.update({ busy: true, stage: "render", error: undefined });
    this.timer = setTimeout(() => {
      void this.render();
    }, 70);
  }

  private update(patch: Partial<RawPreviewState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.publish(this.state);
  }

  private async render() {
    if (
      this.disposed ||
      !this.initialized ||
      this.running ||
      !this.valid ||
      this.renderedRevision === this.revision
    )
      return;
    const revision = this.revision;
    this.running = true;
    try {
      const bytes = await this.dependencies.render(this.assetId, this.values);
      if (this.disposed || revision !== this.revision) return;
      const url = this.dependencies.createUrl(bytes);
      const previous = this.state.url;
      this.renderedRevision = revision;
      this.update({ url, busy: false, error: undefined });
      if (previous) this.dependencies.revokeUrl(previous);
    } catch (error) {
      if (revision === this.revision) this.update({ busy: false, error: String(error) });
    } finally {
      this.running = false;
      if (!this.disposed && revision !== this.revision) void this.render();
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    if (this.state.url) this.dependencies.revokeUrl(this.state.url);
  }
}
