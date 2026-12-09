import { invoke, isTauri } from "@tauri-apps/api/core";
import { renderMasks } from "./mask-renderer";
import { retouchStrokes } from "./retouch";
import { renderRetouch } from "./retouch-renderer";
import { cropCanvas } from "./crop";
import type { ProjectPhoto } from "@/features/projects/types";
import { drawBitmapAdjustments } from "./bitmap-adjustments";
import { nativeRawPhoto, rawEngine } from "./raw-engine";
import { defaultExportName, exportExtensions, type PhotoExportOptions } from "./export-options";
import { isValidExportSize, type ExportImageSize } from "./export-size";

export function canExportPhoto(photo: ProjectPhoto): boolean {
  return photo.isRaw ? nativeRawPhoto(photo) : Boolean(photo.previewUrl);
}

export async function getExportDirectory(): Promise<string> {
  const settings = await invoke<{ exportDirectory: string }>("get_directory_settings");
  return settings.exportDirectory;
}

export function chooseExportDirectory(directory?: string): Promise<string | null> {
  return invoke("choose_export_directory", { directory });
}

export async function exportPhoto(
  photo: ProjectPhoto,
  options: PhotoExportOptions = { fileName: defaultExportName(photo.name), format: "png" },
): Promise<string | undefined> {
  if (options.imageSize && !isValidExportSize(options.imageSize))
    throw new Error("图像尺寸无效或超过 8000 万像素");
  if (photo.isRaw) {
    if (!nativeRawPhoto(photo) || !photo.assetId) throw new Error("请在桌面版中导出 RAW 显影结果");
    return rawEngine.export(photo.assetId, options, photo.adjustments);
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
  const cropped = cropCanvas(canvas, photo.adjustments?.crop, photo.adjustments?.geometry);
  const output = options.imageSize ? resizeCanvas(cropped, options.imageSize) : cropped;
  const mimeType = options.format === "jpeg" ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob>((resolve, reject) => {
    output.toBlob(
      (result) =>
        result?.type === mimeType ? resolve(result) : reject(new Error("无法生成导出图片")),
      mimeType,
      options.format === "jpeg" ? 0.92 : undefined,
    );
  });

  if (isTauri()) {
    return invoke<string>("export_bitmap_photo", new Uint8Array(await blob.arrayBuffer()), {
      headers: { "x-export-options": encodeURIComponent(JSON.stringify(options)) },
    });
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = options.fileName + exportExtensions[options.format];
  document.body.append(link);
  link.click();
  link.remove();
  // Allow the browser/WebView to consume the download before releasing the blob.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function resizeCanvas(source: HTMLCanvasElement, size: ExportImageSize) {
  if (source.width === size.width && source.height === size.height) return source;
  const output = document.createElement("canvas");
  output.width = size.width;
  output.height = size.height;
  const context = output.getContext("2d");
  if (!context) throw new Error("无法生成导出图片");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, size.width, size.height);
  return output;
}
