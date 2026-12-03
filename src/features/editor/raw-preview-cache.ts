import type { PhotoAdjustments } from "@/features/projects/types";
import { PreviewFrameQueue } from "./preview-frame-queue";
import { engineAdjustments } from "./adjustments";
import {
  rawEngine,
  RawPreviewSession,
  type RawPreviewInfo,
  type RawPreviewState,
} from "./raw-engine";
import {
  RawPreviewRenderer,
  decodePreviewPixels,
  type RawPreviewFrame,
} from "./raw-preview-renderer";
import { SystemRawPreviewSession } from "./system-raw-session";

type Renderer = {
  render: (
    values?: PhotoAdjustments,
    options?: { scale?: number; lensBlurInteractive?: boolean },
  ) => RawPreviewFrame;
  dispose: () => void;
  readonly estimatedBytes?: number;
  readonly canvas?: HTMLCanvasElement;
  invalidate?: () => void;
};
type Dependencies = {
  prepare: typeof rawEngine.prepare;
  pixels: typeof rawEngine.pixels;
  createRenderer: (bytes: ArrayBuffer, info: RawPreviewInfo) => Renderer;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (id: number) => void;
};
const dependencies: Dependencies = {
  ...rawEngine,
  createRenderer: (bytes, info) =>
    new RawPreviewRenderer(
      decodePreviewPixels(bytes),
      info.fragmentShader,
      info.whiteBalance,
      false,
      info.cameraLook,
    ),
};

/** One original-resolution editing resource per photo, retained across selection. */
export class RawPreviewResource {
  private state: RawPreviewState;
  private listeners = new Set<(value: RawPreviewState) => void>();
  private disposed = false;
  private started = false;
  private renderer?: Renderer;
  private fallback?: RawPreviewSession;
  private system?: SystemRawPreviewSession;
  private values = engineAdjustments();
  private interactive = false;
  private pendingRender = false;
  private frames: PreviewFrameQueue;
  private detachContextListener?: () => void;
  constructor(
    readonly assetId: string,
    private deps: Dependencies = dependencies,
    private memoryChanged = () => {},
  ) {
    this.state = { assetId, busy: true, stage: "decode" };
    this.frames = new PreviewFrameQueue(deps.requestFrame, deps.cancelFrame);
  }
  get snapshot() {
    return this.state;
  }
  get estimatedBytes() {
    return (
      this.renderer?.estimatedBytes ??
      (this.state.url && this.state.info ? this.state.info.width * this.state.info.height * 14 : 0)
    );
  }
  subscribe(listener: (state: RawPreviewState) => void) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.frames.cancel();
    };
  }
  private publish = (patch: Partial<RawPreviewState>) => {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener(this.state));
    if (patch.url) this.memoryChanged();
  };
  request(values?: PhotoAdjustments, interactive = false) {
    if (this.disposed) return;
    const { masks: previousMasks, ...previous } = this.values;
    const wasInteractive = this.interactive;
    try {
      // Framing is applied by the canvas/output layer, never by the pixel renderer.
      this.values = { ...engineAdjustments(values), crop: undefined, geometry: undefined };
    } catch (error) {
      this.publish({ error: String(error), busy: false });
      return;
    }
    this.interactive = interactive;
    const { masks: nextMasks, ...next } = this.values;
    const changed =
      previousMasks !== nextMasks || JSON.stringify(previous) !== JSON.stringify(next);
    if (
      !changed &&
      wasInteractive === interactive &&
      !this.pendingRender &&
      this.state.frame &&
      !this.state.error
    )
      return;
    if (this.system) this.system.request(this.values, interactive);
    else if (this.fallback) {
      if (changed || !this.state.url || this.state.error) this.fallback.request(this.values);
    } else if (this.renderer) {
      this.pendingRender = true;
      this.frames.schedule(() => this.present());
    }
  }
  private present() {
    if (!this.renderer || this.disposed) return;
    try {
      const rendered = this.renderer.render(this.values, {
        scale: 1,
        lensBlurInteractive: this.interactive,
      });
      const frame =
        rendered.needsAttachRedraw === false ? rendered : { ...rendered, onAttach: this.attach };
      this.pendingRender = false;
      this.publish({ frame, busy: false, error: undefined });
      this.memoryChanged();
    } catch {
      this.useFallback();
    }
  }
  private attach = () => {
    if (!this.renderer || this.disposed) return;
    // Reparenting a previously detached WebGL canvas may discard its drawable.
    // Redraw after DOM/layout attachment even when the parameters are unchanged.
    this.renderer.invalidate?.();
    this.pendingRender = true;
    this.frames.schedule(() => this.present());
  };
  private listenForContextLoss() {
    const canvas = this.renderer?.canvas;
    if (!canvas) return;
    const lost = () => {
      if (!this.disposed && this.renderer) this.useFallback();
    };
    canvas.addEventListener("webglcontextlost", lost);
    this.detachContextListener = () => canvas.removeEventListener("webglcontextlost", lost);
  }
  private useFallback() {
    this.frames.cancel();
    this.detachContextListener?.();
    this.detachContextListener = undefined;
    this.renderer?.dispose();
    this.renderer = undefined;
    this.publish({ frame: undefined, url: undefined, busy: true, stage: "render" });
    this.fallback = new RawPreviewSession(this.assetId, this.publish);
    this.fallback.request(this.values);
    void this.fallback.start(this.state.info);
  }
  async start() {
    if (this.started || this.disposed) return;
    this.started = true;
    try {
      const info = await this.deps.prepare(this.assetId);
      if (this.disposed) return;
      this.publish({ info, stage: "transfer" });
      if (info.systemRendered) {
        this.system = new SystemRawPreviewSession(this.assetId, info, this.publish);
        this.system.start(this.values, this.interactive);
        return;
      }
      try {
        const bytes = await this.deps.pixels(this.assetId);
        if (this.disposed) return;
        this.publish({ stage: "render" });
        this.renderer = this.deps.createRenderer(bytes, info);
        this.listenForContextLoss();
        this.present();
      } catch {
        if (!this.disposed) this.useFallback();
      }
    } catch (error) {
      this.publish({ error: String(error), busy: false });
    }
  }
  dispose() {
    this.disposed = true;
    this.frames.cancel();
    this.detachContextListener?.();
    this.detachContextListener = undefined;
    this.listeners.clear();
    this.renderer?.dispose();
    this.renderer = undefined;
    this.fallback?.dispose();
    this.system?.dispose();
  }
}

/** LRU limits cover full float input and GPU buffers, never a reduced input. */
export class RawPreviewPool {
  private entries = new Map<string, RawPreviewResource>();
  private active?: string;
  constructor(
    private deps: Dependencies = dependencies,
    private maxEntries = 2,
    private maxBytes = 1536 * 1024 * 1024,
  ) {}
  acquire(assetId: string) {
    this.active = assetId;
    let entry = this.entries.get(assetId);
    if (entry) this.entries.delete(assetId);
    else entry = new RawPreviewResource(assetId, this.deps, () => this.prune());
    this.entries.set(assetId, entry);
    this.prune();
    return entry;
  }
  private prune() {
    let bytes = [...this.entries.values()].reduce((n, e) => n + e.estimatedBytes, 0);
    for (const [id, entry] of this.entries) {
      if (this.entries.size <= this.maxEntries && bytes <= this.maxBytes) break;
      if (id === this.active) continue;
      bytes -= entry.estimatedBytes;
      this.entries.delete(id);
      entry.dispose();
    }
  }
  dispose() {
    this.entries.forEach((e) => e.dispose());
    this.entries.clear();
  }
}
