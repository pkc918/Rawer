import { useEffect, useLayoutEffect, useRef, type ImgHTMLAttributes } from "react";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";

/** Main view borrows the renderer's canvas; secondary views take bounded snapshots. */
export function PreviewImage({
  frame,
  maxDimension = Infinity,
  direct = false,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & {
  frame?: RawPreviewFrame;
  maxDimension?: number;
  direct?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(frame);
  latest.current = frame;
  const borrowed = direct ? frame?.canvas : undefined;
  const scale = frame
    ? Math.min(1, maxDimension / Math.max(frame.canvas.width, frame.canvas.height))
    : 1;
  const width = frame ? Math.max(1, Math.round(frame.canvas.width * scale)) : 1;
  const height = frame ? Math.max(1, Math.round(frame.canvas.height * scale)) : 1;
  useLayoutEffect(() => {
    const parent = host.current;
    if (!borrowed || !parent) return;
    const previousStyle = borrowed.style.cssText;
    const previousHidden = borrowed.getAttribute("aria-hidden");
    borrowed.style.cssText =
      "display:block;width:100%;height:100%;image-rendering:inherit;pointer-events:none";
    borrowed.setAttribute("aria-hidden", "true");
    parent.appendChild(borrowed);
    frame?.onAttach?.();
    return () => {
      if (borrowed.parentNode === parent) parent.removeChild(borrowed);
      borrowed.style.cssText = previousStyle;
      if (previousHidden === null) borrowed.removeAttribute("aria-hidden");
      else borrowed.setAttribute("aria-hidden", previousHidden);
    };
  }, [borrowed]);
  const snapshotTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (borrowed || !frame || snapshotTimer.current !== undefined) return;
    snapshotTimer.current = setTimeout(
      () => {
        snapshotTimer.current = undefined;
        const source = latest.current?.canvas;
        if (!source || !canvas.current) return;
        const context = canvas.current.getContext("2d");
        context?.clearRect(0, 0, width, height);
        context?.drawImage(source, 0, 0, width, height);
      },
      Number.isFinite(maxDimension) ? 100 : 0,
    );
  }, [borrowed, frame, width, height, maxDimension]);
  useEffect(
    () => () => {
      clearTimeout(snapshotTimer.current);
      snapshotTimer.current = undefined;
    },
    [],
  );
  return frame ? (
    borrowed ? (
      <div
        ref={host}
        role={props.alt ? "img" : undefined}
        aria-label={props.alt || undefined}
        aria-hidden={!props.alt || undefined}
        className={props.className}
        style={props.style}
      />
    ) : (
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
    )
  ) : (
    <img {...props} />
  );
}
