import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import type { RawPreviewFrame } from "./raw-preview-renderer";
import { BitmapPreviewRenderer } from "./bitmap-preview-renderer";
import { defaultAdjustments } from "./editor-state";
import { PreviewFrameQueue } from "./preview-frame-queue";

/** Decode once; every edit starts from the original, at native resolution by default. */
export function useBitmapPreview(
  photo?: ProjectPhoto,
  original = false,
  maxDimension = Infinity,
  interactive = false,
) {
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
  const renderer = useRef<BitmapPreviewRenderer | undefined>(undefined);
  const [frames] = useState(() => new PreviewFrameQueue());

  useEffect(
    () => () => {
      frames.cancel();
      renderer.current?.dispose();
      renderer.current = undefined;
    },
    [source, frames],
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
    frames.schedule(() => {
      try {
        renderer.current ??= new BitmapPreviewRenderer();
        setResult({
          source,
          photoId,
          frame: renderer.current.render(
            bitmap.image,
            original ? defaultAdjustments : (adjustments ?? defaultAdjustments),
            maxDimension,
            interactive,
          ),
        });
      } catch {
        // Keep the last valid preview if a source temporarily becomes unreadable.
      }
    });
  }, [source, photoId, bitmap, original, adjustments, maxDimension, interactive, frames]);

  return source && result?.source === source && result.photoId === photoId
    ? result.frame
    : undefined;
}
