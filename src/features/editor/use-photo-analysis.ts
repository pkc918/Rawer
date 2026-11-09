import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { previewFilter, defaultAdjustments } from "./editor-state";
import { calculateHistogram, histogramPaths, pixelClipping } from "./histogram";
import type { RawPreviewFrame } from "./raw-preview-renderer";
import type { ProjectPhoto } from "@/features/projects/types";

export type PhotoAnalysis = {
  pixels: ImageData;
  paths: ReturnType<typeof histogramPaths>;
  clipped: { shadows: boolean; highlights: boolean };
};

/** Share one bounded, filtered preview between the histogram, warnings and readout. */
export function usePhotoAnalysis(
  photo?: ProjectPhoto,
  frame?: RawPreviewFrame,
  original = false,
  paused = false,
) {
  const source = photo?.previewUrl;
  const photoId = photo?.id;
  const filter =
    frame || original || photo?.isRaw
      ? "none"
      : previewFilter(photo?.adjustments ?? defaultAdjustments);
  const [result, setResult] = useState<{
    photoId?: string;
    analysis: PhotoAnalysis;
  }>();
  const [bitmap, setBitmap] = useState<{
    photoId?: string;
    source: string;
    image: HTMLImageElement;
  }>();
  const analysisCanvas = useRef<HTMLCanvasElement | null>(null);
  const bitmapSource = frame ? undefined : source;

  // Decode only when the image changes, never for each slider/drag update.
  useEffect(() => {
    if (!bitmapSource) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!cancelled) setBitmap({ photoId, source: bitmapSource, image });
    };
    image.src = bitmapSource;
    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [photoId, bitmapSource]);

  // Analyze the current frame before paint. The previous graph remains visible
  // until a replacement is ready, including when the native fallback decodes.
  useLayoutEffect(() => {
    if (paused) return;
    const image =
      frame?.canvas ??
      (bitmap && bitmap.photoId === photoId && bitmap.source === source ? bitmap.image : undefined);
    if (!image) return;
    const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
    const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
    if (!width || !height) return;
    try {
      const canvas = (analysisCanvas.current ??= document.createElement("canvas"));
      const scale = Math.min(1, 512 / Math.max(width, height));
      const scaledWidth = Math.max(1, Math.round(width * scale));
      const scaledHeight = Math.max(1, Math.round(height * scale));
      if (canvas.width !== scaledWidth) canvas.width = scaledWidth;
      if (canvas.height !== scaledHeight) canvas.height = scaledHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.filter = filter;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const clipped = { shadows: false, highlights: false };
      for (let i = 0; i < pixels.data.length; i += 4) {
        if (!pixels.data[i + 3]) continue;
        const pixel = pixelClipping(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
        clipped.shadows ||= pixel.shadows;
        clipped.highlights ||= pixel.highlights;
      }
      setResult({
        photoId,
        analysis: { pixels, paths: histogramPaths(calculateHistogram(pixels.data)), clipped },
      });
    } catch {
      // Keep the last valid graph if a preview is temporarily unreadable.
    }
  }, [photoId, source, frame, filter, bitmap, paused]);

  return {
    analysis: (source || frame) && result?.photoId === photoId ? result?.analysis : undefined,
  };
}
