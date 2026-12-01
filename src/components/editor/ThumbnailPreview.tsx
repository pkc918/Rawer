import { cropCanvas, resolveCrop, type CropSettings } from "@/features/editor/crop";
import { hasGeometry, type GeometrySettings } from "@/features/editor/geometry";
import { memo, useLayoutEffect, useRef, useState } from "react";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import { cn } from "@/lib/utils";

/** Keep the original image mounted; reveal a snapshot only after its pixels exist. */
export const ThumbnailPreview = memo(function ThumbnailPreview({
  src,
  frame,
  filter,
  crop,
  geometry,
}: {
  src?: string;
  frame?: RawPreviewFrame;
  filter?: string;
  crop?: CropSettings;
  geometry?: GeometrySettings;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [loadedSource, setLoadedSource] = useState<string>();
  const [painted, setPainted] = useState<{ src: string | undefined }>();
  useLayoutEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let input = frame?.canvas;
    const fallback = loadedSource === src ? image.current : null;
    const context = target.getContext("2d");
    if (!context) return;
    try {
      if (!input && fallback?.complete && fallback.naturalWidth && hasGeometry(geometry)) {
        input = document.createElement("canvas");
        const scale = Math.min(1, 320 / Math.max(fallback.naturalWidth, fallback.naturalHeight));
        input.width = Math.max(1, Math.round(fallback.naturalWidth * scale));
        input.height = Math.max(1, Math.round(fallback.naturalHeight * scale));
        const staging = input.getContext("2d")!;
        staging.filter = filter ?? "none";
        staging.drawImage(fallback, 0, 0, input.width, input.height);
      }
      if (!input) {
        target.width = target.height = 1;
        setPainted(undefined);
        return;
      }
      const source = cropCanvas(input, crop, geometry, 320);
      if (target.width !== source.width) target.width = source.width;
      if (target.height !== source.height) target.height = source.height;
      context.globalCompositeOperation = "copy";
      context.drawImage(source, 0, 0);
      setPainted((current) => (current && current.src === src ? current : { src }));
    } catch {
      // The original thumbnail remains underneath if a source is temporarily unreadable.
      setPainted(undefined);
    }
  }, [src, frame, crop, geometry, loadedSource, filter]);
  const box = resolveCrop(crop);
  const visible = Boolean(painted && painted.src === src);
  return (
    <div className="relative block size-full overflow-hidden rounded-lg">
      <img
        ref={image}
        src={src}
        onLoad={() => setLoadedSource(src)}
        alt=""
        loading="lazy"
        draggable={false}
        className={cn(
          "absolute inset-0 size-full object-contain",
          visible && "motion-safe:transition-[visibility] motion-safe:duration-100",
        )}
        style={{
          filter,
          transform: `rotate(${box.angle}deg)`,
          visibility: visible ? "hidden" : "visible",
          width: `${100 / box.width}%`,
          height: `${100 / box.height}%`,
          left: `${(-box.x / box.width) * 100}%`,
          top: `${(-box.y / box.height) * 100}%`,
        }}
      />
      <canvas
        ref={canvas}
        width={1}
        height={1}
        aria-hidden="true"
        className="absolute inset-0 size-full object-contain motion-safe:transition-opacity motion-safe:duration-100"
        style={{ opacity: visible ? 1 : 0 }}
      />
    </div>
  );
});
