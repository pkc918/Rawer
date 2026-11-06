import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { engineAdjustments } from "./adjustments";
import type { RawWhiteBalanceCalibration } from "./white-balance";

export type RawPreviewInfo = {
  engineVersion: number;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  baselinePath: string;
  camera: string;
  warnings: string[];
  fragmentShader: string;
  whiteBalance?: RawWhiteBalanceCalibration | null;
};

export function nativeRawPhoto(photo?: ProjectPhoto): boolean {
  return Boolean(photo?.isRaw && photo.assetId && isTauri());
}

export const rawEngine = {
  prepare: (assetId: string) => invoke<RawPreviewInfo>("prepare_raw_photo", { assetId }),
  detailPixels: (
    assetId: string,
    centerX: number,
    centerY: number,
    width: number,
    height: number,
  ) => invoke<ArrayBuffer>("load_raw_detail_pixels", { assetId, centerX, centerY, width, height }),
  pixels: (assetId: string) => invoke<ArrayBuffer>("load_raw_preview_pixels", { assetId }),
  render: (assetId: string, adjustments: PhotoAdjustments) =>
    invoke<ArrayBuffer>("render_raw_preview", {
      assetId,
      adjustments: engineAdjustments(adjustments),
    }),
  export: (assetId: string, adjustments?: PhotoAdjustments) =>
    invoke<string>("export_raw_photo", { assetId, adjustments: engineAdjustments(adjustments) }),
  baselineUrl: (info: RawPreviewInfo) => convertFileSrc(info.baselinePath),
};

export type RawPreviewState = {
  assetId: string;
  info?: RawPreviewInfo;
  url?: string;
  busy: boolean;
  error?: string;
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
    this.state = { assetId, busy: true };
  }

  async start() {
    try {
      const info = await this.dependencies.prepare(this.assetId);
      if (this.disposed) return;
      this.initialized = true;
      this.update({ info });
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
    this.update({ busy: true, error: undefined });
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
