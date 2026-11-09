import type { PhotoAdjustments } from "@/features/projects/types";
import { engineAdjustments } from "./adjustments";
import {
  rawEngine,
  RawPreviewSession,
  type RawPreviewInfo,
  type RawPreviewState,
} from "./raw-engine";
import { decodePreviewPixels, RawPreviewRenderer } from "./raw-preview-renderer";

// These edits must run on the sensor-backed system filter before its view.
const primaryKeys = [
  "exposure",
  "temperatureKelvin",
  "temperature",
  "tint",
  "tintAbsolute",
  "contrast",
  "highlights",
  "shadows",
  "whites",
  "blacks",
  "saturation",
  "vibrance",
] as const;
export function systemRawKey(values?: PhotoAdjustments) {
  const p = engineAdjustments(values);
  return JSON.stringify(
    primaryKeys.map((key) =>
      key === "temperature" && p.temperatureKelvin !== undefined ? 0 : p[key],
    ),
  );
}
type Renderer = Pick<RawPreviewRenderer, "render" | "uploadPixels" | "dispose">;
type Dependencies = {
  pixels: typeof rawEngine.pixels;
  createRenderer: (bytes: ArrayBuffer, info: RawPreviewInfo) => Renderer;
};

/** Retains the original RAW in the native service. Only primary edits request
 * a new system view; secondary edits reuse its floating-point GPU input. */
export class SystemRawPreviewSession {
  private disposed = false;
  private running = false;
  private values = engineAdjustments();
  private interactive = false;
  private sourceKey?: string;
  private failedKey?: string;
  private renderer?: Renderer;
  private fallback?: RawPreviewSession;
  private timer?: ReturnType<typeof setTimeout>;
  private state: RawPreviewState;
  constructor(
    private assetId: string,
    private info: RawPreviewInfo,
    private publish: (state: RawPreviewState) => void,
    private dependencies: Dependencies = {
      pixels: rawEngine.pixels,
      createRenderer: (bytes, prepared) =>
        new RawPreviewRenderer(
          decodePreviewPixels(bytes),
          prepared.fragmentShader,
          prepared.whiteBalance,
          true,
        ),
    },
  ) {
    this.state = { assetId, info, busy: true, stage: "transfer" };
  }
  start(values?: PhotoAdjustments, interactive = false) {
    this.request(values, interactive);
    clearTimeout(this.timer);
    void this.load();
  }
  request(values?: PhotoAdjustments, interactive = false) {
    if (this.disposed) return;
    try {
      this.values = engineAdjustments(values);
    } catch (error) {
      this.update({ busy: false, error: String(error) });
      return;
    }
    this.interactive = interactive;
    if (this.fallback) {
      this.fallback.request(this.values);
      return;
    }
    const key = systemRawKey(this.values);
    if (this.sourceKey === key && this.renderer) {
      this.present();
      return;
    }
    this.failedKey = undefined;
    this.update({ busy: true, stage: "render", error: undefined });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(), 70);
  }
  private update(patch: Partial<RawPreviewState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.publish(this.state);
  }
  private present() {
    if (!this.renderer || this.disposed) return;
    try {
      const frame = this.renderer.render(this.values, {
        scale: 1,
        lensBlurInteractive: this.interactive,
      });
      this.update({ frame, busy: false, error: undefined });
    } catch {
      this.useFallback();
    }
  }
  private useFallback() {
    this.renderer?.dispose();
    this.renderer = undefined;
    this.fallback = new RawPreviewSession(this.assetId, this.publish);
    this.fallback.request(this.values);
    void this.fallback.start(this.info);
  }
  private async load() {
    const values = this.values;
    const key = systemRawKey(values);
    if (
      this.disposed ||
      this.running ||
      this.fallback ||
      key === this.sourceKey ||
      key === this.failedKey
    )
      return;
    this.running = true;
    try {
      const bytes = await this.dependencies.pixels(this.assetId, values);
      if (this.disposed || systemRawKey(this.values) !== key) return;
      try {
        if (this.renderer) this.renderer.uploadPixels(decodePreviewPixels(bytes));
        else this.renderer = this.dependencies.createRenderer(bytes, this.info);
        this.sourceKey = key;
        this.present();
      } catch {
        this.useFallback();
      }
    } catch (error) {
      if (!this.disposed && systemRawKey(this.values) === key) {
        this.failedKey = key;
        this.update({ busy: false, error: String(error) });
      }
    } finally {
      this.running = false;
      if (
        !this.disposed &&
        !this.fallback &&
        systemRawKey(this.values) !== this.sourceKey &&
        systemRawKey(this.values) !== this.failedKey
      )
        void this.load();
    }
  }
  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    this.renderer?.dispose();
    this.fallback?.dispose();
  }
}
