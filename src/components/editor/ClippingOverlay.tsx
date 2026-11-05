import { useLayoutEffect, useRef } from "react";
import { clippingMask, type ClippingWarnings } from "@/features/editor/histogram";
import type { PhotoAnalysis } from "@/features/editor/use-photo-analysis";

export function ClippingOverlay({
  analysis,
  warnings,
}: {
  analysis?: PhotoAnalysis;
  warnings: ClippingWarnings;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!analysis || !canvas.current || (!warnings.shadows && !warnings.highlights)) return;
    const { pixels } = analysis;
    const context = canvas.current.getContext("2d");
    context?.putImageData(
      new ImageData(clippingMask(pixels.data, warnings), pixels.width, pixels.height),
      0,
      0,
    );
  }, [analysis, warnings.shadows, warnings.highlights]);
  if (!analysis || (!warnings.shadows && !warnings.highlights)) return null;
  return (
    <canvas
      ref={canvas}
      width={analysis.pixels.width}
      height={analysis.pixels.height}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
