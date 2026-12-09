import type { PhotoAdjustments } from "@/features/projects/types";
import { resolveCrop } from "./crop";
import { transposePhoto } from "./geometry";

export type ExportImageSize = { width: number; height: number };

export const maxExportImagePixels = 80_000_000;
const maxExportDimension = 32_768;

/** Output dimensions before image resize, including orientation and crop. */
export function exportBaseSize(
  width?: number,
  height?: number,
  adjustments?: PhotoAdjustments,
  orientation?: number,
): ExportImageSize | undefined {
  if (!positiveInteger(width) || !positiveInteger(height)) return;
  const crop = resolveCrop(adjustments?.crop);
  const swappedByExif = typeof orientation === "number" && orientation >= 5 && orientation <= 8;
  const transposed = swappedByExif !== transposePhoto(adjustments?.geometry);
  const frameWidth = transposed ? height : width;
  const frameHeight = transposed ? width : height;
  return {
    width: Math.max(1, Math.round(frameWidth * crop.width)),
    height: Math.max(1, Math.round(frameHeight * crop.height)),
  };
}

export function isValidExportSize(value?: ExportImageSize): value is ExportImageSize {
  return Boolean(
    value &&
    positiveInteger(value.width) &&
    positiveInteger(value.height) &&
    value.width <= maxExportDimension &&
    value.height <= maxExportDimension &&
    value.width * value.height <= maxExportImagePixels,
  );
}

export function exportSizeFromWidth(base: ExportImageSize, width: number): ExportImageSize {
  const next = Math.max(1, Math.round(width));
  return {
    width: next,
    height: Math.max(1, Math.round((next * base.height) / base.width)),
  };
}

export function exportSizeFromHeight(base: ExportImageSize, height: number): ExportImageSize {
  const next = Math.max(1, Math.round(height));
  return {
    width: Math.max(1, Math.round((next * base.width) / base.height)),
    height: next,
  };
}

export function exportSizeFromPercent(base: ExportImageSize, percent: number): ExportImageSize {
  const factor = Math.max(0, percent) / 100;
  return {
    width: Math.max(1, Math.round(base.width * factor)),
    height: Math.max(1, Math.round(base.height * factor)),
  };
}

export function exportSizePercent(base: ExportImageSize, size: ExportImageSize) {
  return Math.round((size.width / base.width) * 100);
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}
