import type { AgentPhotoSnapshot } from "@rawer/shared";
import { MAX_AGENT_PREVIEW_BYTES } from "@rawer/shared";
import type { ProjectPhoto } from "@/features/projects/types";
import { BitmapPreviewRenderer } from "@/features/editor/bitmap-preview-renderer";
import { RawPreviewResource } from "@/features/editor/raw-preview-cache";
import { renderCropCanvas, sameCrop } from "@/features/editor/crop";
import {
  editorParametersToAdjustments,
  createPhotoEditorState,
  type PhotoEditorState,
} from "@/features/editor/editor-parameters";

function encode(
  canvas: HTMLCanvasElement,
  state: PhotoEditorState,
  isRaw: boolean,
): AgentPhotoSnapshot {
  const sourceAspect = canvas.width / canvas.height;
  const geometry = state.geometry;
  const { canvas: cropped, crop } = renderCropCanvas(canvas, state.values.crop, geometry, 1600);
  const scale = Math.min(1, 1600 / Math.max(cropped.width, cropped.height));
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(cropped.width * scale));
  output.height = Math.max(1, Math.round(cropped.height * scale));
  const context = output.getContext("2d");
  if (!context) throw new Error("无法生成 Agent 预览");
  context.drawImage(cropped, 0, 0, output.width, output.height);
  let dataBase64 = output.toDataURL("image/jpeg", 0.85).split(",")[1];
  if (dataBase64.length > Math.ceil(MAX_AGENT_PREVIEW_BYTES / 3) * 4)
    dataBase64 = output.toDataURL("image/jpeg", 0.6).split(",")[1];
  if (dataBase64.length > Math.ceil(MAX_AGENT_PREVIEW_BYTES / 3) * 4)
    throw new Error("Agent 预览图片过大");
  return {
    isRaw,
    sourceAspect,
    parameters: structuredClone(state.values),
    ...(geometry ? { geometry: structuredClone(geometry) } : {}),
    ...(!sameCrop(crop, state.values.crop) ? { renderedCrop: crop } : {}),
    image: { mimeType: "image/jpeg", width: output.width, height: output.height, dataBase64 },
  };
}

/** Isolated render resource: never borrow an in-flight editor frame or modify its state. */
export class AgentPreviewRenderer {
  private raw?: RawPreviewResource;
  private bitmap?: BitmapPreviewRenderer;
  private image?: HTMLImageElement;
  private last?: { key: string; snapshot: AgentPhotoSnapshot };
  private disposed = false;
  private cancel?: () => void;

  async render(photo: ProjectPhoto): Promise<AgentPhotoSnapshot> {
    if (this.disposed) throw new Error("预览已结束");
    const state = createPhotoEditorState(photo);
    const values = editorParametersToAdjustments(state.values, state.geometry);
    const key = JSON.stringify(values);
    if (this.last?.key === key)
      return { ...this.last.snapshot, parameters: structuredClone(state.values) };
    const encodeFrame = (canvas: HTMLCanvasElement) => encode(canvas, state, Boolean(photo.isRaw));
    let snapshot: AgentPhotoSnapshot;
    if (photo.isRaw) {
      if (!photo.assetId) throw new Error("此 RAW 缺少原片");
      this.raw ??= new RawPreviewResource(photo.assetId);
      snapshot = await new Promise<AgentPhotoSnapshot>((resolve, reject) => {
        let armed = false;
        let settled = false;
        const finish = (error?: Error, result?: AgentPhotoSnapshot) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          detach();
          this.cancel = undefined;
          if (error) reject(error);
          else resolve(result!);
        };
        const timer = window.setTimeout(() => finish(new Error("生成 Agent 预览超时")), 25_000);
        this.cancel = () => finish(new Error("预览已结束"));
        const detach = this.raw!.subscribe((value) => {
          if (!armed) return;
          if (value.error) finish(new Error("无法显影 Agent 预览"));
          else if (!value.busy && value.frame) {
            try {
              finish(undefined, encodeFrame(value.frame.canvas));
            } catch {
              finish(new Error("无法生成 Agent 预览"));
            }
          } else if (!value.busy && value.url) {
            // Native/system fallback uses the same developed output as the editor.
            void this.loadImage(value.url)
              .then((image) => {
                if (settled || this.disposed) return;
                const canvas = document.createElement("canvas");
                canvas.width = image.naturalWidth;
                canvas.height = image.naturalHeight;
                const context = canvas.getContext("2d");
                if (!context) throw new Error("无法生成 Agent 预览");
                context.drawImage(image, 0, 0);
                finish(undefined, encodeFrame(canvas));
              })
              .catch(() => finish(new Error("无法生成 Agent 预览")));
          }
        });
        armed = true;
        this.raw!.request(values, false);
        void this.raw!.start();
      });
    } else {
      if (!photo.previewUrl) throw new Error("此照片缺少可用的原始图像");
      const image = this.image ?? (await this.loadImage(photo.previewUrl));
      if (this.disposed) throw new Error("预览已结束");
      this.image = image;
      this.bitmap ??= new BitmapPreviewRenderer();
      snapshot = encodeFrame(this.bitmap.render(this.image, values, Infinity, false).canvas);
    }
    if (this.disposed) throw new Error("预览已结束");
    this.last = { key, snapshot };
    return snapshot;
  }
  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      const timer = window.setTimeout(() => {
        image.onload = null;
        image.onerror = null;
        reject(new Error("载入照片超时"));
      }, 20_000);
      image.onload = () => {
        clearTimeout(timer);
        resolve(image);
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(new Error("无法载入照片"));
      };
      image.src = url;
    });
  }
  dispose() {
    this.disposed = true;
    this.cancel?.();
    this.raw?.dispose();
    this.bitmap?.dispose();
    this.image = undefined;
    this.last = undefined;
  }
}
