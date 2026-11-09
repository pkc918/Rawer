import { useLayoutEffect, useRef, type ImgHTMLAttributes } from "react";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";

/** Canvas, thumbnail and histogram all consume the same developed frame. */
export function PreviewImage({
  frame,
  maxDimension = Infinity,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & { frame?: RawPreviewFrame; maxDimension?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scale = frame
    ? Math.min(1, maxDimension / Math.max(frame.canvas.width, frame.canvas.height))
    : 1;
  const width = frame ? Math.max(1, Math.round(frame.canvas.width * scale)) : 1;
  const height = frame ? Math.max(1, Math.round(frame.canvas.height * scale)) : 1;
  useLayoutEffect(() => {
    if (!frame || !canvas.current) return;
    const context = canvas.current.getContext("2d");
    context?.clearRect(0, 0, width, height);
    context?.drawImage(frame.canvas, 0, 0, width, height);
  }, [frame, width, height]);
  return frame ? (
    <canvas
      ref={canvas}
      width={width}
      height={height}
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
