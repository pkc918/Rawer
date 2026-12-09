import type { PhotoAdjustments } from "@/features/projects/types";
import { cropCanvas } from "./crop";

export type ExportPreviewSource = {
  canvas?: HTMLCanvasElement;
  previewUrl?: string;
};

const previewMaxDimension = 2048;

/** Render the edited frame at preview size, including the final crop. */
export function exportPreviewUrl(
  source: ExportPreviewSource | undefined,
  adjustments: PhotoAdjustments | undefined,
): string | undefined {
  if (!source?.canvas) return source?.previewUrl;
  const canvas = source.canvas;
  if (!canvas.width || !canvas.height) return source.previewUrl;

  const scale = Math.min(1, previewMaxDimension / Math.max(canvas.width, canvas.height));
  let input = canvas;
  if (scale < 1) {
    const scaled = document.createElement("canvas");
    scaled.width = Math.max(1, Math.round(canvas.width * scale));
    scaled.height = Math.max(1, Math.round(canvas.height * scale));
    const context = scaled.getContext("2d");
    if (!context) return source.previewUrl;
    context.drawImage(canvas, 0, 0, scaled.width, scaled.height);
    input = scaled;
  }

  try {
    return cropCanvas(
      input,
      adjustments?.crop,
      adjustments?.geometry,
      previewMaxDimension,
    ).toDataURL("image/jpeg", 0.92);
  } catch {
    return source.previewUrl;
  }
}
