import { cropCanvas, resolveCrop, type CropSettings } from "@/features/editor/crop";
import { memo, useLayoutEffect, useRef, useState } from "react";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import { cn } from "@/lib/utils";

/** Keep the original image mounted; reveal a snapshot only after its pixels exist. */
export const ThumbnailPreview = memo(function ThumbnailPreview({
  src,
  frame,
  filter,
  crop,
}: {
  src?: string;
  frame?: RawPreviewFrame;
  filter?: string;
  crop?: CropSettings;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<{ src: string | undefined }>();
  useLayoutEffect(() => {
    const target = canvas.current;
    if (!target) return;
    if (!frame) {
      target.width = target.height = 1;
      setPainted(undefined);
      return;
    }
    const context = target.getContext("2d");
    if (!context) return;
    try {
      const source = cropCanvas(frame.canvas, crop);
      if (target.width !== source.width) target.width = source.width;
      if (target.height !== source.height) target.height = source.height;
      context.globalCompositeOperation = "copy";
      context.drawImage(source, 0, 0);
      setPainted((current) => (current && current.src === src ? current : { src }));
    } catch {
      // The original thumbnail remains underneath if a source is temporarily unreadable.
      setPainted(undefined);
    }
  }, [src, frame, crop]);
  const box = resolveCrop(crop);
  const visible = Boolean(frame && painted && painted.src === src);
  return (
    <div className="relative block size-full overflow-hidden rounded-lg">
      <img
        src={src}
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
