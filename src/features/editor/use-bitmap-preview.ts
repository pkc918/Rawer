import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import type { RawPreviewFrame } from "./raw-preview-renderer";
import { drawBitmapAdjustments } from "./bitmap-adjustments";
import { defaultAdjustments } from "./editor-state";
import { disposeBitmapEffects } from "./bitmap-effects-renderer";

/** Decode once, then redraw a bounded canvas synchronously with each edit. */
export function useBitmapPreview(photo?: ProjectPhoto, original = false, maxDimension = 1600) {
  const source = photo?.isRaw ? undefined : photo?.previewUrl;
  const photoId = photo?.id;
  const adjustments = photo?.adjustments;
  const [bitmap, setBitmap] = useState<{
    source: string;
    photoId?: string;
    image: HTMLImageElement;
  }>();
  const [result, setResult] = useState<{
    source: string;
    photoId?: string;
    frame: RawPreviewFrame;
  }>();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const revision = useRef(0);

  useEffect(
    () => () => {
      if (canvas.current) disposeBitmapEffects(canvas.current);
    },
    [source],
  );

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!cancelled) setBitmap({ source, photoId, image });
    };
    image.src = source;
    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [source, photoId]);

  useLayoutEffect(() => {
    if (!source || !bitmap || bitmap.source !== source || bitmap.photoId !== photoId) return;
    const image = bitmap.image;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    const target = (canvas.current ??= document.createElement("canvas"));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;
    const context = target.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    try {
      const aberration = drawBitmapAdjustments(
        context,
        image,
        original ? defaultAdjustments : adjustments,
        {
          gpuEffects: true,
          detail: { scale },
        },
      );
      setResult({
        source,
        photoId,
        frame: { canvas: target, revision: ++revision.current, aberration },
      });
    } catch {
      // Keep the last valid preview if a source temporarily becomes unreadable.
    }
  }, [source, photoId, bitmap, original, adjustments, maxDimension]);

  return source && result?.source === source && result.photoId === photoId
    ? result.frame
    : undefined;
}
