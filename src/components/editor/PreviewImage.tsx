import { useLayoutEffect, useRef, type ImgHTMLAttributes } from "react";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";

/** Canvas, thumbnail and histogram all consume the same developed frame. */
export function PreviewImage({
  frame,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & { frame?: RawPreviewFrame }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!frame || !canvas.current) return;
    const context = canvas.current.getContext("2d");
    context?.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
    context?.drawImage(frame.canvas, 0, 0);
  }, [frame]);
  return frame ? (
    <canvas
      ref={canvas}
      width={frame.canvas.width}
      height={frame.canvas.height}
      role={props.alt ? "img" : undefined}
      aria-label={props.alt || undefined}
      aria-hidden={!props.alt || undefined}
      className={props.className}
      style={props.style}
    />
  ) : (
    <img {...props} />
  );
}
