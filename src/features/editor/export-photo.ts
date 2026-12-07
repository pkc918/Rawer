import { invoke, isTauri } from "@tauri-apps/api/core";
import { renderMasks } from "./mask-renderer";
import { retouchStrokes } from "./retouch";
import { renderRetouch } from "./retouch-renderer";
import { cropCanvas } from "./crop";
import type { ProjectPhoto } from "@/features/projects/types";
import { drawBitmapAdjustments } from "./bitmap-adjustments";
import { nativeRawPhoto, rawEngine } from "./raw-engine";

export async function exportPhoto(photo: ProjectPhoto): Promise<string | undefined> {
  if (photo.isRaw) {
    if (!nativeRawPhoto(photo) || !photo.assetId) throw new Error("请在桌面版中导出 RAW 显影结果");
    return rawEngine.export(photo.assetId, photo.adjustments);
  }
  if (!photo.previewUrl) throw new Error("这张照片暂不支持导出");
  const image = new Image();
  image.src = photo.previewUrl;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", {
    willReadFrequently: Boolean(photo.adjustments?.masks?.items.length),
  });
  if (!context) throw new Error("无法生成导出图片");
  drawBitmapAdjustments(context, image, photo.adjustments);
  renderRetouch(context, retouchStrokes(photo.adjustments));
  renderMasks(context, photo.adjustments?.masks);
  const output = cropCanvas(canvas, photo.adjustments?.crop, photo.adjustments?.geometry);
  const blob = await new Promise<Blob>((resolve, reject) => {
    output.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("无法生成导出图片"))),
      "image/png",
    );
  });

  if (isTauri()) {
    return invoke<string>("export_bitmap_photo", new Uint8Array(await blob.arrayBuffer()), {
      headers: { "x-file-name": encodeURIComponent(photo.name) },
    });
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${photo.name.replace(/\.[^.]+$/, "") || "photo"}-edited.png`;
  document.body.append(link);
  link.click();
  link.remove();
  // Allow the browser/WebView to consume the download before releasing the blob.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
